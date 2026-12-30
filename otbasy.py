#!/usr/bin/python3
"""«Отбасы чат» на домашнем сервере (Ubuntu + Tailscale). Приложение работает отдельно от других:
своя база данных, своя программа, свой пользователь системы, свои файлы, свои копии, свой адрес.

  sudo otbasy install           поставить чат
  sudo otbasy status            адрес и состояние
  sudo otbasy live              открыть чат для семьи
  sudo otbasy check             закрыть чат для других, оставить себе
  sudo otbasy code              код первого входа владельца
  sudo otbasy update            взять новую версию сейчас
  sudo otbasy stop              остановить
  sudo otbasy start             запустить
  sudo otbasy backup            сделать копию сейчас
  sudo otbasy backups           список копий
  sudo otbasy restore           вернуть данные из последней копии
  sudo otbasy remove            убрать чат, данные и копии остаются

Прежний чат в облаке Google программа не меняет и не удаляет.
Другие приложения и сайты сервера программа не меняет.
"""
import builtins, datetime, hashlib, io, json, os, pwd, re, secrets, shutil, signal, socket, subprocess, sys, tarfile, time, urllib.error, urllib.request

GH = 'https://codeload.github.com/woodlasercutshop/%s/tar.gz/refs/heads/%s'
REPO, BRANCH = 'OtbasyChat', 'home-server'
PORT, KEEP, PATH, TITLE, CMD = 10000, 14, '/OtbasyChat', '«Отбасы чат»', 'otbasy'
BIN, USER, UNIT, LIB, DATA = '/usr/local/bin/otbasy', 'shop_otbasy', 'shop-otbasy', '/usr/local/lib/shop-otbasy', '/var/lib/shop-otbasy'
COPIES, SOCK, STAGE, TOOL = '/var/backups/shop-otbasy', '/run/shop-otbasy/http.sock', '/var/lib/shop-otbasy-fetch', LIB + '/tool.py'
OK_PATH = re.compile(r'^(?:[\w-]+/)*[\w-][\w.-]*\.(?:html|js|css|json|png|svg|apk)$')
MAX_FILE, MAX_ALL = 30 << 20, 200 << 20


def installed():
    return os.path.exists(f'/etc/systemd/system/{UNIT}.service')


CREATE = "create database %s owner %s encoding 'UTF8' locale 'C.UTF-8' locale_provider icu icu_locale 'en-US' template template0;"
TUNE = ('revoke all on database {0} from public;', "alter database {0} set timezone = 'UTC';")
NO_LAN = '127.0.0.0/8 10.0.0.0/8 172.16.0.0/12 192.168.0.0/16 169.254.0.0/16 100.64.0.0/10 ::1/128 fc00::/7 fe80::/10'


def units(port, base, own):
    """Программы systemd чата."""
    at = '34'
    return {f'{UNIT}-update.service': f"""[Unit]
Description={UNIT}: new version from GitHub
Wants=network-online.target
After=network-online.target

[Service]
Type=oneshot
ExecStart=/usr/bin/python3 -I {TOOL} fetch
ExecStartPost=+/usr/bin/python3 -I {TOOL} apply
DynamicUser=yes
StateDirectory={UNIT}-fetch
UMask=0022
NoNewPrivileges=yes
ProtectSystem=strict
ProtectHome=yes
PrivateDevices=yes
CapabilityBoundingSet=
RestrictAddressFamilies=AF_INET AF_INET6 AF_UNIX AF_NETLINK
MemoryMax=900M
TimeoutStartSec=1200
""", f'{UNIT}-update.timer': f"""[Unit]
Description={UNIT}: check for a new version

[Timer]
OnBootSec=4min
OnUnitActiveSec=30min
RandomizedDelaySec=120

[Install]
WantedBy=timers.target
""", f'{UNIT}.service': f"""[Unit]
Description=Otbasy chat
Wants=postgresql.service network-online.target
After=postgresql.service network-online.target tailscaled.service
StartLimitIntervalSec=0

[Service]
User={USER}
Group={USER}
ExecStart=/usr/bin/node {LIB}/srv/current/server.mjs
Environment=NODE_ENV=production SHOP_DB={USER} SHOP_SOCK={SOCK} SHOP_FILES={DATA}/files SHOP_WWW={LIB}/www SHOP_PGPORT={port} SHOP_BASE={base}
Restart=always
RestartSec=3
RuntimeDirectory={UNIT}
RuntimeDirectoryMode=0750
StateDirectory={UNIT}
StateDirectoryMode=0700
UMask=0077
RestrictAddressFamilies=AF_UNIX AF_INET AF_INET6 AF_NETLINK
IPAddressDeny={NO_LAN}
IPAddressAllow=127.0.0.53 127.0.0.54 100.100.100.100 {own}
NoNewPrivileges=yes
ProtectSystem=strict
ProtectHome=yes
PrivateTmp=yes
PrivateDevices=yes
ProtectKernelTunables=yes
ProtectKernelModules=yes
ProtectControlGroups=yes
RestrictSUIDSGID=yes
RestrictNamespaces=yes
LockPersonality=yes
CapabilityBoundingSet=
MemoryMax=700M
TasksMax=200

[Install]
WantedBy=multi-user.target
""", f'{UNIT}-copy.service': f"""[Unit]
Description={UNIT}: daily copy of data
After=postgresql.service

[Service]
Type=oneshot
ExecStart=/usr/bin/python3 -I {TOOL} backup
Nice=10
""", f'{UNIT}-copy.timer': f"""[Unit]
Description={UNIT}: daily copy of data

[Timer]
OnCalendar=*-*-* 03:{at}:00 Asia/Almaty
Persistent=true

[Install]
WantedBy=timers.target
""", f'{UNIT}-keep.service': f"""[Unit]
Description={UNIT}: own address on the shared port
After=tailscaled.service postgresql.service

[Service]
Type=oneshot
ExecStart=/usr/bin/python3 -I {TOOL} keep
""", f'{UNIT}-keep.timer': f"""[Unit]
Description={UNIT}: own address on the shared port

[Timer]
OnBootSec=2min
OnUnitActiveSec=2min

[Install]
WantedBy=timers.target
"""}


def print(*a, **k):
    try:
        builtins.print(*a, **k)
    except OSError:
        pass


def stop(text):
    print('\nСТОП. ' + text)
    sys.exit(1)


def run(*a, check=True, env=None):
    r = subprocess.run(a, stdin=subprocess.DEVNULL, capture_output=True, text=True, env={**os.environ, **(env or {})})
    if check and r.returncode:
        stop(f'Команда не сработала: {" ".join(a)}\n{(r.stderr or r.stdout).strip()[-600:]}')
    return r.stdout


def write(path, text, mode=0o644):
    with open(path + '.new', 'w' if isinstance(text, str) else 'wb', opener=lambda p, f: os.open(p, f, mode)) as f:
        f.write(text)
    os.chmod(path + '.new', mode)
    os.replace(path + '.new', path)


def point(link, target):
    """Заменяет ссылку без перерыва."""
    if os.path.lexists(link + '.new'):
        os.unlink(link + '.new')
    os.symlink(target, link + '.new')
    os.replace(link + '.new', link)


# ---------- загрузка с GitHub (без прав root, запускает systemd) ----------
def download(repo, branch, name):
    """Архив хранилища или None, если версия не изменилась."""
    tag_file = f'{STAGE}/{name}.etag'
    tag = open(tag_file).read() if os.path.exists(tag_file) else ''
    req = urllib.request.Request(GH % (repo, branch), headers={'User-Agent': 'home-server', **({'If-None-Match': tag} if tag else {})})
    try:
        with urllib.request.urlopen(req, timeout=120) as r:
            data, new = r.read(MAX_ALL + 1), r.headers.get('ETag', '')
    except urllib.error.HTTPError as e:
        if e.code == 304:
            return None
        raise
    if len(data) > MAX_ALL:
        raise SystemExit('Архив слишком большой.')
    files, total = {}, 0
    with tarfile.open(fileobj=io.BytesIO(data), mode='r:gz') as t:
        for m in t:
            n = m.name.partition('/')[2]
            if not m.isreg() or m.size > MAX_FILE:
                continue
            total += m.size
            if total > MAX_ALL:
                raise SystemExit('Архив слишком большой.')
            files[n] = t.extractfile(m).read()
    return files, new


def stage(name, files, tag):
    """Кладёт новую версию рядом. Содержимое не изменилось: чат не перезапускается."""
    mark = hashlib.sha256(b''.join(n.encode() + b'\0' + hashlib.sha256(files[n]).digest() for n in sorted(files))).hexdigest()
    old = f'{STAGE}/{name}.mark'
    same = os.path.exists(old) and open(old).read() == mark
    todo = [(f'{name}.etag', tag)]
    if not same:
        ver = time.strftime('%Y%m%d-%H%M%S', time.gmtime())
        top = f'{STAGE}/{name}.d'
        shutil.rmtree(top, ignore_errors=True)
        for n, body in files.items():
            p = f'{top}/{ver}/{n}'
            os.makedirs(os.path.dirname(p), exist_ok=True)
            with open(p, 'wb') as f:
                f.write(body)
        todo += [(f'{name}.next', ver), (f'{name}.mark', mark)]
    for n, v in todo:
        with open(f'{STAGE}/{n}', 'w') as f:
            f.write(v)
    print(f'{name}: ' + ('версия не изменилась.' if same else f'загружена версия {ver}, файлов {len(files)}.'))


def fetch():
    os.umask(0o022)
    got = download(REPO, BRANCH, 'chat')
    if not got:
        print('Версия не изменилась.')
        return
    files, tag = got
    srv = {n[5:]: b for n, b in files.items() if re.fullmatch(r'home/(server\.mjs|db/\d{3}_\w+\.sql)', n)}
    www = {n[9:]: b for n, b in files.items() if n.startswith('home/www/') and OK_PATH.match(n[9:])}
    miss = [n for n in ('index.html', 'config.js', 'sw.js', 'app.js', 'protect.js', 'apk.json', 'otbasy-chat.apk') if not www.get(n)]
    if 'server.mjs' not in srv or len(srv) < 2 or miss:
        raise SystemExit('Старая версия осталась. Нет файлов: ' + ', '.join(miss or ['сервер']))
    if b'<script src="protect.js">' not in www['index.html']:
        raise SystemExit('Старая версия осталась. Нет защиты от копирования.')
    stage('server', srv, tag)
    stage('pages', www, tag)
    with open(f'{STAGE}/chat.etag', 'w') as f:
        f.write(tag)


def apply():
    """Ставит загруженное: база, сервер, страницы. Новый сервер не отвечает: возвращается старый."""
    def take(name, root):
        f = f'{STAGE}/{name}.next'
        ver = open(f).read().strip() if os.path.exists(f) else ''
        if not re.fullmatch(r'\d{8}-\d{6}', ver) or os.path.exists(f'{root}/{ver}') or not os.path.isdir(f'{STAGE}/{name}.d/{ver}'):
            return ''
        os.makedirs(root, exist_ok=True)
        shutil.copytree(f'{STAGE}/{name}.d/{ver}', f'{root}/{ver}.part', symlinks=True)
        for d, _, names in os.walk(f'{root}/{ver}.part'):
            for p in (d, *(os.path.join(d, n) for n in names)):
                os.chown(p, 0, 0, follow_symlinks=False)
                if not os.path.islink(p):
                    os.chmod(p, 0o755 if os.path.isdir(p) else 0o644)
        os.rename(f'{root}/{ver}.part', f'{root}/{ver}')
        return ver

    def clean(root, cur):
        for x in sorted(v for v in os.listdir(root) if re.fullmatch(r'\d{8}-\d{6}', v))[:-2]:
            if x != cur:
                shutil.rmtree(f'{root}/{x}', ignore_errors=True)

    if ver := take('pages', LIB + '/pages'):
        point(LIB + '/www', f'{LIB}/pages/{ver}')
        clean(LIB + '/pages', ver)
        print(f'Страницы: версия {ver} работает.')
    srv, cur = LIB + '/srv', LIB + '/srv/current'
    ver = take('server', srv)
    if not ver:
        return
    old = os.readlink(cur) if os.path.islink(cur) else ''
    try:
        schema(f'{srv}/{ver}/db')
        point(cur, ver)
        run('systemctl', 'restart', UNIT + '.service')
        if not healthy():
            raise RuntimeError('Сервер чата не отвечает.\n' + run('journalctl', '-u', UNIT + '.service', '-n', '8', '-o', 'cat', '--no-pager', check=False))
    except (RuntimeError, SystemExit) as e:
        if old:
            point(cur, old)
            run('systemctl', 'restart', UNIT + '.service')
            healthy()
            print('Вернул старую версию сервера.')     # папка новой версии остаётся: повторной попытки не будет
        raise SystemExit(str(e) or 1)
    clean(srv, ver)
    print(f'Сервер: версия {ver} работает.')


def http(path, method='GET', body=b'', head=''):
    """Запрос к серверу чата через файл-сокет."""
    try:
        with socket.socket(socket.AF_UNIX) as c:
            c.settimeout(20)
            c.connect(SOCK)
            c.sendall(f'{method} {path} HTTP/1.1\r\nHost: home\r\nConnection: close\r\nContent-Type: application/json\r\n{head}Content-Length: {len(body)}\r\n\r\n'.encode() + body)
            out = b''
            while d := c.recv(65536):
                out += d
        return out if out.startswith(b'HTTP/1.1 200') else b''
    except OSError:
        return b''


def healthy(wait=60):
    end = time.time() + wait
    while time.time() < end:
        if b'"ok":true' in http('/health') and b'"open"' in http('/api/state'):
            return True
        if run('systemctl', 'show', UNIT + '.service', '-p', 'NRestarts', '--value', check=False).strip() not in ('', '0', '1'):
            return False
        time.sleep(1)
    return False


# ---------- база ----------
def pg_port():
    rows = [r.split() for r in run('pg_lsclusters', '-h', check=False).splitlines()] if shutil.which('pg_lsclusters') else []
    ports = sorted((int(r[2]) for r in rows if len(r) > 3 and r[3].startswith('online')), key=lambda p: (p != 5432, p))
    return ports[0] if ports else None


def unit_text():
    f = f'/etc/systemd/system/{UNIT}.service'
    return open(f).read() if os.path.exists(f) else stop(f'{TITLE}: чат не стоит. Введите: sudo {CMD} install')


def unit_port():
    return re.search(r'SHOP_PGPORT=(\d+)', unit_text()).group(1)


def base_url():
    return re.search(r'SHOP_BASE=(\S+)', unit_text()).group(1)


def psql(text, user='', db='', port=None, **v):
    args = [x for k, val in v.items() for x in ('-v', f'{k}={val}')]
    r = subprocess.run(['runuser', '-u', user or USER, '--', 'psql', '-XqAt', '-p', str(port or unit_port()), '-d', db or USER, '-v', 'ON_ERROR_STOP=1', *args, '-f', '-'],
                       cwd='/', capture_output=True, input=text if isinstance(text, bytes) else text.encode())
    if r.returncode:
        err = re.sub(r'^.*?ERROR:\s*', '', r.stderr.decode(errors='replace').strip(), flags=re.S).splitlines()
        stop('База: ' + (err[0][:300] if err else 'ошибка'))
    return r.stdout.decode().strip()


def kv(k, v=None):
    if v is None:
        return psql("select value from home.kv where key = :'k';", k=k)
    psql("insert into home.kv values (:'k', :'v') on conflict (key) do update set value = excluded.value;", k=k, v=v)


def schema(folder):
    """Устройство базы: все файлы сразу или ничего."""
    parts = [open(f'{folder}/{n}', 'rb').read() for n in sorted(os.listdir(folder))]
    mark = hashlib.sha256(b'\0'.join(parts)).hexdigest()
    have = psql("select to_regclass('home.kv') is not null;") == 't'
    if have and kv('schema') == mark:
        return
    if have:
        backup('до обновления')
    psql(b'set client_min_messages = warning;\nbegin;\n' + b'\n'.join(parts) + b"\ninsert into home.kv values ('schema', '" + mark.encode() + b"') on conflict (key) do update set value = excluded.value;\ncommit;\n")
    print('Устройство базы обновлено.')


def packages():
    need = []
    if not pg_port():
        need.append('postgresql')
    if not os.path.exists('/usr/bin/node'):
        need.append('nodejs')
    if need:
        print('    Ставлю из Ubuntu: ' + ', '.join(need) + '. Это занимает несколько минут.', flush=True)
        env = {'DEBIAN_FRONTEND': 'noninteractive', 'NEEDRESTART_SUSPEND': '1', 'LC_ALL': 'C.UTF-8'}
        run('apt-get', '-o', 'DPkg::Lock::Timeout=600', '-qq', 'update', env=env, check=False)
        run('apt-get', '-o', 'DPkg::Lock::Timeout=600', '-qq', 'install', '-y', '--no-install-recommends', *need, env=env)
    v = run('/usr/bin/node', '--version')
    if int(re.match(r'v(\d+)', v).group(1)) < 20:
        stop('Нужен Node.js 20 или новее. На сервере стоит ' + v.strip())
    for _ in range(30):
        if p := pg_port():
            return p
        time.sleep(1)
    stop('База PostgreSQL не запустилась. Пришлите снимок ответа команды: pg_lsclusters')


def make_base(port):
    """Своя база и свой пользователь. Другие приложения не могут открыть эту базу."""
    try:
        pwd.getpwnam(USER)
    except KeyError:
        run('useradd', '--system', '--user-group', '--no-create-home', '--home-dir', DATA, '--shell', '/usr/sbin/nologin', USER)
    q = lambda t: psql(t, 'postgres', 'postgres', port)
    if not q(f"select 1 from pg_roles where rolname = '{USER}';"):
        q(f'create role {USER} login connection limit 20;')
    if not q(f"select 1 from pg_database where datname = '{USER}';"):
        q(CREATE % (USER, USER))
    for t in TUNE:
        q(t.format(USER))


def get(url):
    with urllib.request.urlopen(urllib.request.Request(url, headers={'User-Agent': 'home-server'}), timeout=30) as r:
        return r.read(1 << 20)


# ---------- копии ----------
def link_tree(a, b):
    """Копия папки файлов. Файлы не меняются, поэтому копия не занимает место второй раз."""
    def one(x, y):
        try:
            os.link(x, y)
        except OSError:
            shutil.copy2(x, y)
    shutil.copytree(a, b, copy_function=one, ignore=shutil.ignore_patterns('*.tmp', '*.new'))


def copies():
    return sorted((x for x in (os.listdir(COPIES) if os.path.isdir(COPIES) else []) if re.fullmatch(r'\d{4}-\d\d-\d\d_\d\d-\d\d-\d\d', x)), reverse=True)


def backup(why=''):
    os.makedirs(COPIES, exist_ok=True)
    os.chmod(COPIES, 0o700)
    while True:
        name = datetime.datetime.now(datetime.timezone(datetime.timedelta(hours=5))).strftime('%Y-%m-%d_%H-%M-%S')
        if not os.path.exists(f'{COPIES}/{name}') and not os.path.exists(f'{COPIES}/.{name}'):
            break
        time.sleep(0.3)
    tmp, port = f'{COPIES}/.{name}', unit_port()
    os.mkdir(tmp, 0o700)
    um = os.umask(0o077)
    with open(tmp + '/base.dump', 'wb') as f:
        r = subprocess.run(['runuser', '-u', USER, '--', 'pg_dump', '-p', port, '-d', USER, '-Fc'], cwd='/', stdout=f, stderr=subprocess.PIPE)
        f.flush()
        os.fsync(f.fileno())
    if r.returncode or subprocess.run(['pg_restore', '-l', tmp + '/base.dump'], capture_output=True).returncode:
        shutil.rmtree(tmp)
        stop('Копия не сделана: ' + r.stderr.decode(errors='replace')[-300:])
    if os.path.isdir(DATA + '/files'):
        link_tree(DATA + '/files', tmp + '/files')
    if why:
        write(tmp + '/why.txt', why, 0o600)
    os.rename(tmp, f'{COPIES}/{name}')
    for x in copies()[KEEP:]:
        shutil.rmtree(f'{COPIES}/{x}')
    os.umask(um)
    print(f'    Копия готова: {name}')


def backups():
    for x in copies() or stop(f'Копий ещё нет. Введите: sudo {CMD} backup'):
        why = open(f'{COPIES}/{x}/why.txt').read() if os.path.exists(f'{COPIES}/{x}/why.txt') else ''
        print(f'{x}  {os.path.getsize(f"{COPIES}/{x}/base.dump") / 1024:.0f} КБ  {why}'.rstrip())


def restore(which=''):
    port = unit_port()
    src = which if which.startswith('/') else f'{COPIES}/{which or (copies() or [stop("Копий нет.")])[0]}'
    if not os.path.isfile(src + '/base.dump'):
        stop(f'Нет такой копии. Введите: sudo {CMD} backups')
    adm, mode = lambda t: psql(t, 'postgres', 'postgres', port), kv('mode')
    print('1/4 Сохраняю нынешние данные')
    backup('до восстановления')
    print('2/4 Читаю копию ' + os.path.basename(src))
    adm(f'drop database if exists {USER}_new;')
    adm(CREATE % (USER + '_new', USER))
    with open(src + '/base.dump', 'rb') as f:
        r = subprocess.run(['runuser', '-u', USER, '--', 'pg_restore', '-p', port, '-d', USER + '_new', '--no-owner', '--exit-on-error'], cwd='/', stdin=f, capture_output=True)
    if r.returncode:
        adm(f'drop database if exists {USER}_new;')
        stop('Копия не читается. Данные не изменены.\n' + r.stderr.decode(errors='replace')[-300:])
    new = DATA + '/files.new'
    shutil.rmtree(new, ignore_errors=True)
    if os.path.isdir(src + '/files'):
        link_tree(src + '/files', new)
    else:
        os.mkdir(new)
    u = pwd.getpwnam(USER)
    for d, _, names in os.walk(new):
        for p in (d, *(os.path.join(d, n) for n in names)):
            os.chown(p, u.pw_uid, u.pw_gid)
    print('3/4 Меняю данные')
    run('systemctl', 'stop', UNIT + '.service')
    adm(f"select pg_terminate_backend(pid) from pg_stat_activity where datname = '{USER}';")
    adm(f'drop database if exists {USER}_old;')
    adm(f'begin; alter database {USER} rename to {USER}_old; alter database {USER}_new rename to {USER}; commit;')
    for t in TUNE:
        adm(t.format(USER))
    shutil.rmtree(DATA + '/files', ignore_errors=True)
    os.rename(new, DATA + '/files')
    print('4/4 Запускаю сервер')
    schema(LIB + '/srv/current/db')
    if mode:
        kv('mode', mode)                 # старая копия не возвращает режим проверки
    run('systemctl', 'start', UNIT + '.service')
    if not healthy():
        stop('Сервер не отвечает после восстановления. Пришлите снимок этого текста.')
    adm(f'drop database if exists {USER}_old;')
    print('ГОТОВО. Данные восстановлены.')


# ---------- Tailscale ----------
def ts_json(*a):
    try:
        return json.loads(run('tailscale', *a, '--json') or '{}') or {}
    except ValueError:
        return {}


def ts_ready():
    exe = shutil.which('tailscale') or stop('Tailscale не найден на этом сервере.')
    if '/snap/' in exe:
        stop('Tailscale стоит как snap. Пришлите снимок этого текста.')
    st = ts_json('status')
    if st.get('BackendState') != 'Running':
        stop('Tailscale не подключён. Введите: sudo tailscale up')
    return st['Self']['DNSName'].rstrip('.'), ' '.join(st['Self'].get('TailscaleIPs') or [])


def handlers():
    """Адреса общего порта: путь и программа. Открыт ли порт для всех."""
    cfg = ts_json('serve', 'status')
    out, public = {}, False
    for hp, web in (cfg.get('Web') or {}).items():
        if hp.endswith(f':{PORT}'):
            out.update({p.rstrip('/') or '/': h.get('Proxy') or '?' for p, h in (web.get('Handlers') or {}).items()})
            public = public or bool((cfg.get('AllowFunnel') or {}).get(hp))
    return out, public


def ours():
    return handlers()[0].get(PATH) == 'unix:' + SOCK


def port_busy():
    """Мешает ли другая программа. Порт общий: у каждого приложения свой путь, чужие пути не меняются."""
    have = handlers()[0]
    if have:
        return have.get(PATH, 'unix:' + SOCK) != 'unix:' + SOCK
    cfg = ts_json('serve', 'status')
    used = {int(p) for p in (cfg.get('TCP') or {})}
    for fg in (cfg.get('Foreground') or {}).values():
        used |= {int(p) for p in (fg.get('TCP') or {})}
    for f in ('/proc/net/tcp', '/proc/net/tcp6'):
        try:
            used |= {int(x.split()[1].rpartition(':')[2], 16) for x in open(f).readlines()[1:] if x.split()[3] == '0A'}
        except OSError:
            pass
    return PORT in used


def serve(public):
    """Добавляет путь приложения. Порт уже открыт для всех: он остаётся открытым, другие приложения не меняются."""
    want = public
    for n in range(6):                       # другая программа может менять адреса в ту же секунду
        before, was = handlers()
        if want and not was and any(p != PATH and not re.fullmatch(r'unix:/run/shop-[\w-]+/http\.sock', v) for p, v in before.items()):
            stop(f'На порту {PORT} стоит другое приложение, закрытое для всех. Порт открывается целиком. Ничего не изменено. Пришлите снимок этого текста.')
        public = want or was
        r = subprocess.run(['tailscale', 'funnel' if public else 'serve', '--bg', '--yes', f'--https={PORT}', '--set-path=' + PATH, 'unix:' + SOCK], stdin=subprocess.DEVNULL, capture_output=True, text=True)
        if not r.returncode or 'etag mismatch' not in r.stdout + r.stderr:
            break
        time.sleep(1 + secrets.randbelow(20) / 10)
    after, now = handlers()
    if r.returncode or not ours() or now != public or any(after.get(p) != v for p, v in before.items()):
        stop('Tailscale не открыл адрес. Если ниже есть ссылка, откройте её. Потом повторите команду. Если ссылки нет, пришлите снимок.\n' + (r.stdout + r.stderr).strip()[-600:])


def answer(url):
    try:
        if b'protect.js' not in get(url + '/'):
            return 'открывается не та страница'
        return b'"open":true' in get(url + '/api/state') or 'сервер чата не отвечает'
    except Exception as e:
        return str(e)


def wait_answer(url):
    end = time.time() + 120
    while (r := answer(url)) is not True and time.time() < end:
        time.sleep(4)
    return r


def keep():
    """Другая программа на общем порту может убрать весь порт. Проверка возвращает адрес чата."""
    if not installed() or not kv('mode'):
        return
    have, public = handlers()
    if have.get(PATH):
        return                               # адрес на месте или занят: ничего не меняется
    serve(kv('mode') == 'live' and (public or not have))
    print('Адрес возвращён.')


# ---------- команды ----------
def install():
    print(f'\n===== {TITLE} =====')
    print('1/5 Проверяю Tailscale')
    host, ips = ts_ready()
    if port_busy():
        stop(f'Порт {PORT} занят другой программой. Ничего не изменено. Пришлите снимок этого текста.')
    print(f'2/5 Готовлю программы и свою базу {USER}', flush=True)
    db, url = packages(), f'https://{host}:{PORT}{PATH}'
    make_base(db)
    os.makedirs(LIB, exist_ok=True)
    if os.path.realpath(__file__) != BIN:
        shutil.copyfile(__file__, BIN)
    os.chmod(BIN, 0o755)
    write(TOOL, open(os.path.realpath(__file__), 'rb').read(), 0o755)
    for name, text in units(db, url, ips).items():
        write('/etc/systemd/system/' + name, text)
    run('systemctl', 'daemon-reload')
    run('systemctl', 'enable', UNIT + '.service')
    print('3/5 Загружаю чат с GitHub', flush=True)
    if os.path.exists(LIB + '/srv/current'):
        run('systemctl', 'restart', UNIT + '.service')
    update()
    if not healthy():
        stop(f'Сервер чата не отвечает. Введите: sudo journalctl -u {UNIT} -n 20 --no-pager')
    if not kv('mode'):
        kv('mode', 'check')
    run('systemctl', 'enable', '--now', UNIT + '-update.timer', UNIT + '-copy.timer', UNIT + '-keep.timer')
    backup('после установки')
    print(f'4/5 Открываю адрес {PATH}')
    if not ours():
        serve(False)
    print('5/5 Проверяю адрес. Первый раз это занимает до двух минут', flush=True)
    wait_answer(url)
    print()
    status()


def live(on=True):
    print(f'\n===== {TITLE} =====')
    unit_port()
    ts_ready()
    if on:
        backup('перед открытием')
        if not (ours() and handlers()[1]):
            serve(True)
    kv('mode', 'live' if on else 'check')
    time.sleep(5)
    wait_answer(base_url())
    status()


def code():
    """Код первого входа владельца. Программа хранит только отпечаток кода."""
    n = f'{secrets.randbelow(10 ** 8):08d}'
    kv('owner_code', hashlib.sha256(('owner' + n).encode()).hexdigest() + '|' + str(int((time.time() + 900) * 1000)))
    print(f'Код владельца: {n[:4]} {n[4:]}')
    print('Код действует 15 минут и один раз. Никому не показывайте код.')


def update():
    if subprocess.run(['systemctl', 'start', UNIT + '-update.service'], capture_output=True).returncode:
        stop('Загрузка не удалась.\n' + run('journalctl', '-u', UNIT + '-update.service', '-n', '10', '-o', 'cat', '--no-pager', check=False))


def lid():
    r = run('systemd-analyze', 'cat-config', 'systemd/logind.conf', check=False)
    v = dict(re.findall(r'^\s*(HandleLidSwitch\w*)\s*=\s*(\S+)', r, re.M))
    return v.get('HandleLidSwitchExternalPower', v.get('HandleLidSwitch', 'suspend'))


def status():
    if not installed():
        print(f'{TITLE}: не стоит. Команда: sudo {CMD} install')
        return
    url, mode = base_url(), kv('mode')
    on = run('systemctl', 'is-active', UNIT + '.service', check=False).strip() == 'active'
    res = f'чат остановлен. Команда: sudo {CMD} start' if not on else answer(url) if ours() else 'адрес не открыт'
    print(f'{TITLE}: ' + ('ГОТОВО' if res is True else 'НЕ ОТВЕЧАЕТ: ' + str(res)))
    print(f'  Адрес:  {url}/')
    print('  Режим:  ' + ('рабочий, ОТКРЫТ ДЛЯ СЕМЬИ' if mode == 'live' and handlers()[1] else 'рабочий, закрыт для других' if mode == 'live' else 'проверка, виден только в вашей сети Tailscale'))
    n = psql("""select (select count(*) from chat.docs where coll='users'), (select count(*) from chat.docs where coll='chats'), (select count(*) from chat.docs where path like 'chats/%/messages/%'), (select count(*) from chat.docs where path like '%/blobs/%'), (select count(*) from chat.docs where coll='vault' and old), (select count(*) from chat.docs where coll='users' and old);""").split('|')
    print(f'  База:   {USER}, только для чата. Участников: {n[0]}. Чатов: {n[1]}. Сообщений: {n[2]}. Частей файлов: {n[3]}.')
    if int(n[5]):
        print(f'  Перенос из прежнего чата: участников {n[4]} из {n[5]}.')
    last = (copies() or [''])[0]
    print('  Копия:  каждый день' + (', последняя ' + re.sub(r'^(\d+)-(\d+)-(\d+)_(\d+)-(\d+)-\d+$', r'\3.\2.\1 \4:\5', last) if last else ''))


def switch(on):
    unit_port()
    run('systemctl', 'enable' if on else 'disable', '--now', UNIT + '.service')
    if on:
        healthy()
    status()


def remove():
    if installed() and pg_port():
        backup('до удаления')
    if shutil.which('tailscale') and ours():
        public = handlers()[1]
        run('tailscale', 'funnel' if public else 'serve', f'--https={PORT}', '--set-path=' + PATH, 'off')
    for u in (f'{UNIT}-keep.timer', f'{UNIT}-update.timer', f'{UNIT}-copy.timer', f'{UNIT}-keep.service', f'{UNIT}-update.service', f'{UNIT}-copy.service', f'{UNIT}.service'):
        run('systemctl', 'disable', '--now', u, check=False)
        if os.path.exists('/etc/systemd/system/' + u):
            os.unlink('/etc/systemd/system/' + u)
    run('systemctl', 'daemon-reload')
    for p in (f'/var/lib/private/{UNIT}-fetch', LIB):
        shutil.rmtree(p, ignore_errors=True)
    if os.path.islink(STAGE):
        os.unlink(STAGE)
    print(f'{TITLE}: чат убран. Другие приложения и сайты не изменены.')
    print(f'Данные остались: база {USER}, файлы в {DATA}, копии в {COPIES}.')


def main():
    cmd, args = (sys.argv[1:] or ['status'])[0], sys.argv[2:]
    todo = {'install': install, 'status': status, 'live': live, 'check': lambda: live(False), 'code': code, 'update': lambda: (update(), status()), 'backup': backup, 'fetch': fetch, 'apply': apply, 'keep': keep,
            'start': lambda: switch(True), 'stop': lambda: switch(False), 'backups': backups, 'remove': remove, 'restore': lambda: restore(*args[:1])}.get(cmd)
    if not todo:
        stop('Команды: install, status, live, check, code, update, start, stop, backup, backups, restore, remove')
    if cmd != 'fetch' and os.geteuid():
        stop(f'Введите команду с sudo: sudo {CMD} {cmd}')
    os.umask(0o022)
    signal.signal(signal.SIGHUP, signal.SIG_IGN)  # связь с телефоном прервалась: работа идёт дальше
    todo()
    if cmd in ('install', 'status', 'live') and lid() != 'ignore':
        print('\nВнимание: ноутбук может уснуть с закрытой крышкой. Не закрывайте крышку.')


if __name__ == '__main__':
    sys.stdout.reconfigure(encoding='utf-8', errors='replace', line_buffering=True)
    main()
