on run argv
 set targetName to item 1 of argv
 tell application "System Events"
   set proc to first application process whose name is "Electron" and name of windows contains "Seed Audio Studio"
   tell proc
     try
       set value of attribute "AXManualAccessibility" to true
     end try
     set elements to entire contents of window "Seed Audio Studio"
     set found to {}
     repeat with e in elements
       try
         set desc to description of e as text
         set titleText to name of e as text
         if targetName is "list" then
           if role of e is in {"AXButton", "AXCheckBox", "AXStaticText"} then set end of found to desc & " " & titleText
         else if desc is targetName or titleText is targetName then
           perform action "AXPress" of e
           return "clicked " & targetName
         end if
       end try
     end repeat
     if targetName is not "list" then error ("找不到控件 " & targetName)
     return found
   end tell
 end tell
end run
