; Tarkov Companion installer theme: the code that paints the windows dark.
; Included by installer.nsi AFTER the MUI pages and languages (it uses $mui.* variables).
;
; Everything here only changes colours, fonts and visual styles. Nothing aborts,
; waits or changes install logic, so passive (/P, used by the auto-updater) and
; silent (/S) installs behave exactly as with Tauri's stock template.
; Calls into uxtheme/dwmapi simply do nothing on Windows versions without them.

!ifndef PBM_SETBKCOLOR
  !define PBM_SETBKCOLOR 0x2001
!endif
!define TC_LVM_SETBKCOLOR     0x1001
!define TC_LVM_SETTEXTCOLOR   0x1024
!define TC_LVM_SETTEXTBKCOLOR 0x1026
!define TC_TVM_SETBKCOLOR     0x111D
!define TC_TVM_SETTEXTCOLOR   0x111E

Var TcHeaderFont
Var TcTitleFont

; Turn one of the outer window's etched separator lines into a flat coloured line
!macro TC_FLATLINE ID COLOR
  GetDlgItem $0 $HWNDPARENT ${ID}
  ${If} $0 <> 0
    System::Call 'user32::GetWindowLongW(p r0, i -16) i .r1'
    IntOp $2 $1 & 0x1F
    ${If} $2 = 0x10 ; SS_ETCHEDHORZ
      IntOp $1 $1 - 0x10
      System::Call 'user32::SetWindowLongW(p r0, i -16, i r1)'
    ${EndIf}
    SetCtlColors $0 "" "${COLOR}"
  ${EndIf}
!macroend

!macro TC_DARK_BUTTON HWND
  System::Call 'uxtheme::SetWindowTheme(p ${HWND}, w "DarkMode_Explorer", p 0)'
!macroend

!macro TC_THEME_FUNCTIONS UN

; Outer window: title bar, header strip, separator lines, branding, Back/Next/Cancel
Function ${UN}TcGuiInit
  Push $0
  Push $1
  Push $2

  SetCtlColors $HWNDPARENT "${TC_TEXT}" "${TC_BG}"

  ; Dark title bar (Windows 10 20H1+) and title bar/border colours (Windows 11)
  System::Call 'dwmapi::DwmSetWindowAttribute(p $HWNDPARENT, i 20, *i 1, i 4) i'
  System::Call 'dwmapi::DwmSetWindowAttribute(p $HWNDPARENT, i 35, *i ${TC_PANEL_REF}, i 4) i'
  System::Call 'dwmapi::DwmSetWindowAttribute(p $HWNDPARENT, i 36, *i ${TC_TEXT_REF}, i 4) i'
  System::Call 'dwmapi::DwmSetWindowAttribute(p $HWNDPARENT, i 34, *i ${TC_LINE_REF}, i 4) i'

  ; Header strip
  CreateFont $TcHeaderFont "${TC_HEADER_FONT}" 10 600
  CreateFont $TcTitleFont "${TC_TITLE_FONT}" 20 600
  SetCtlColors $mui.Header.Background "" "${TC_PANEL}"
  SetCtlColors $mui.Header.Text "${TC_ACCENT}" "${TC_PANEL}"
  SetCtlColors $mui.Header.SubText "${TC_MUTED}" "${TC_PANEL}"
  SendMessage $mui.Header.Text ${WM_SETFONT} $TcHeaderFont 0
  GetDlgItem $0 $HWNDPARENT 1046 ; header image
  SetCtlColors $0 "" "${TC_PANEL}"

  ; Lines: khaki under the header, dark grey above the buttons
  !insertmacro TC_FLATLINE 1036 "${TC_ACCENT}"
  !insertmacro TC_FLATLINE 1035 "${TC_LINE}"
  !insertmacro TC_FLATLINE 1045 "${TC_LINE}"

  ; Branding text in the bottom-left corner (the disabled copy is an etched shadow)
  ShowWindow $mui.Branding.Background ${SW_HIDE}
  SetCtlColors $mui.Branding.Text "${TC_MUTED}" "${TC_BG}"

  !insertmacro TC_DARK_BUTTON $mui.Button.Back
  !insertmacro TC_DARK_BUTTON $mui.Button.Next
  !insertmacro TC_DARK_BUTTON $mui.Button.Cancel

  Pop $2
  Pop $1
  Pop $0
FunctionEnd

; Paints a page dialog and every control on it. Stack: window handle.
Function ${UN}TcThemeWindowTree
  Exch $0
  Push $1
  Push $2
  Push $3

  ${If} $0 <> 0
    SetCtlColors $0 "${TC_TEXT}" "${TC_BG}"
    System::Call 'user32::GetWindow(p r0, i 5) p .r1' ; GW_CHILD
    ${DoWhile} $1 <> 0
      System::Call 'user32::GetClassNameW(p r1, w .r2, i 64) i'
      ${If} $2 == "Button"
        System::Call 'user32::GetWindowLongW(p r1, i -16) i .r3'
        IntOp $3 $3 & 0x0F
        ${If} $3 <= 1 ; push buttons
          !insertmacro TC_DARK_BUTTON $1
        ${Else} ; check boxes, radio buttons, group boxes: classic look so the text colour applies
          System::Call 'uxtheme::SetWindowTheme(p r1, w " ", w " ")'
          SetCtlColors $1 "${TC_TEXT}" "${TC_BG}"
        ${EndIf}
      ${ElseIf} $2 == "Static"
        SetCtlColors $1 "${TC_TEXT}" "${TC_BG}"
      ${ElseIf} $2 == "Edit"
        System::Call 'uxtheme::SetWindowTheme(p r1, w "DarkMode_CFD", p 0)'
        SetCtlColors $1 "${TC_TEXT}" "${TC_PANEL2}"
      ${ElseIf} $2 == "ListBox"
      ${OrIf} $2 == "ComboBox"
        System::Call 'uxtheme::SetWindowTheme(p r1, w "DarkMode_CFD", p 0)'
        SetCtlColors $1 "${TC_TEXT}" "${TC_PANEL2}"
      ${ElseIf} $2 == "msctls_progress32"
        ; classic smooth bar so our colours apply
        System::Call 'uxtheme::SetWindowTheme(p r1, w " ", w " ")'
        System::Call 'user32::GetWindowLongW(p r1, i -16) i .r3'
        IntOp $3 $3 | 1 ; PBS_SMOOTH
        System::Call 'user32::SetWindowLongW(p r1, i -16, i r3)'
        SendMessage $1 ${PBM_SETBARCOLOR} 0 ${TC_ACCENT_REF}
        SendMessage $1 ${PBM_SETBKCOLOR} 0 ${TC_PANEL2_REF}
      ${ElseIf} $2 == "SysListView32"
        System::Call 'uxtheme::SetWindowTheme(p r1, w "DarkMode_Explorer", p 0)'
        SendMessage $1 ${TC_LVM_SETBKCOLOR} 0 ${TC_PANEL2_REF}
        SendMessage $1 ${TC_LVM_SETTEXTBKCOLOR} 0 ${TC_PANEL2_REF}
        SendMessage $1 ${TC_LVM_SETTEXTCOLOR} 0 ${TC_TEXT_REF}
      ${ElseIf} $2 == "SysTreeView32"
        System::Call 'uxtheme::SetWindowTheme(p r1, w "DarkMode_Explorer", p 0)'
        SendMessage $1 ${TC_TVM_SETBKCOLOR} 0 ${TC_PANEL2_REF}
        SendMessage $1 ${TC_TVM_SETTEXTCOLOR} 0 ${TC_TEXT_REF}
      ${EndIf}
      System::Call 'user32::GetWindow(p r1, i 2) p .r1' ; GW_HWNDNEXT
    ${Loop}
  ${EndIf}

  Pop $3
  Pop $2
  Pop $1
  Pop $0
FunctionEnd

; MUI page "show" callback: paints the page currently on screen
Function ${UN}TcThemePage
  Push $0
  FindWindow $0 "#32770" "" $HWNDPARENT
  Push $0
  Call ${UN}TcThemeWindowTree
  Pop $0
FunctionEnd

!macroend

!insertmacro TC_THEME_FUNCTIONS ""
!insertmacro TC_THEME_FUNCTIONS "un."

; Welcome page: big khaki title
Function TcShowWelcome
  Call TcThemePage
  SetCtlColors $mui.WelcomePage.Title "${TC_ACCENT}" "${TC_BG}"
  SendMessage $mui.WelcomePage.Title ${WM_SETFONT} $TcTitleFont 0
FunctionEnd

; Finish page: big khaki title, classic check boxes with light text
Function TcShowFinish
  Call TcThemePage
  SetCtlColors $mui.FinishPage.Title "${TC_ACCENT}" "${TC_BG}"
  SendMessage $mui.FinishPage.Title ${WM_SETFONT} $TcTitleFont 0
FunctionEnd

; Uninstall confirm page: Tauri's own show callback adds the "Delete app data" box, then we paint
Function un.TcConfirmShow
  Call un.ConfirmShow
  Call un.TcThemePage
FunctionEnd
