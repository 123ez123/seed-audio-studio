tell application "System Events" to tell (first application process whose name is "Electron" and name of windows contains "Seed Audio Studio")
 set frontmost to true
 set xs to entire contents of window 1
 repeat with e in xs
   if role of e is "AXPopUpButton" and name of e is "范围" then
     perform action "AXPress" of e
     delay 0.2
     key code 125
     key code 36
     return "selected track scope"
   end if
 end repeat
 error "未找到范围菜单"
end tell
