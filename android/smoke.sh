#!/bin/bash
# Starts the app on an emulator and saves screenshots.
P=kz.otbasy.chat; mkdir -p shots
adb install -r -g android/app/build/outputs/apk/debug/app-debug.apk; adb root; sleep 3
adb shell am start -W -n $P/.MainActivity; sleep 25; adb exec-out screencap -p > shots/main.png
adb shell input keyevent KEYCODE_HOME
adb shell "mkdir -p /data/data/$P/shared_prefs; echo '<map><string name=\"ring\">k1</string><string name=\"d\">{&quot;me&quot;:&quot;a&quot;,&quot;lang&quot;:&quot;kk&quot;}</string></map>' > /data/data/$P/shared_prefs/sync.xml; chown -R \$(stat -c %u:%g /data/data/$P) /data/data/$P/shared_prefs; am force-stop $P"
adb shell am start -W -n $P/.IncomingActivity --es id k1 --es who Айгүл --es group Отбасы --ez video true; sleep 4; adb exec-out screencap -p > shots/call.png
adb logcat -d | grep -E "AndroidRuntime|FATAL|chromium|$P" | tail -150 > shots/log.txt
adb shell dumpsys activity activities | grep -E 'ResumedActivity' >> shots/log.txt
true
