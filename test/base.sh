#!/bin/bash
# Учебная база PostgreSQL для проверки. Печатает готово.
B=$(ls -d /usr/lib/postgresql/*/bin | tail -1); D=${PGTMP:-/tmp/otb-pg}
if ! [ -d $D/data ]; then mkdir -p $D && chown postgres $D && runuser -u postgres -- $B/initdb -D $D/data -A trust -E UTF8 --locale=C.UTF-8 >/dev/null; fi
runuser -u postgres -- $B/pg_ctl -D $D/data -o "-k $D -p 5499 -c listen_addresses=''" -l $D/log -w start >/dev/null 2>&1
P="psql -h $D -p 5499 -U postgres -XqAt"; $P -c "select 1 from pg_roles where rolname='shop_otbasy'" | grep -q 1 || $P -c "create role shop_otbasy login"
$P -c "drop database if exists shop_otbasy with (force)" -c "create database shop_otbasy owner shop_otbasy"
psql -h $D -p 5499 -U shop_otbasy -XqAt -f home/db/010_chat.sql shop_otbasy && echo "база готова"
