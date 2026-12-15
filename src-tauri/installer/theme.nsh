; Tarkov Companion installer theme: colours and MUI2 settings.
; Included by installer.nsi BEFORE the MUI pages (defines only, no code).
; The functions that paint the windows are in theme-functions.nsh.
;
; Colours match src/app.css. "RRGGBB" for NSIS, 0x00BBGGRR (COLORREF) for Win32 messages.
!define TC_BG       "0E0F10"
!define TC_PANEL    "16181A"
!define TC_PANEL2   "1D2022"
!define TC_LINE     "2E302C"
!define TC_TEXT     "E4DFCF"
!define TC_MUTED    "8D8A7D"
!define TC_ACCENT   "C8B98A"
!define TC_BG_REF      0x00100F0E
!define TC_PANEL_REF   0x001A1816
!define TC_PANEL2_REF  0x0022201D
!define TC_LINE_REF    0x002C302E
!define TC_TEXT_REF    0x00CFDFE4
!define TC_ACCENT_REF  0x008AB9C8

; Fonts. Bahnschrift ships with Windows 10+; older systems fall back to the default font.
!define TC_TITLE_FONT  "Bahnschrift SemiBold Condensed"
!define TC_HEADER_FONT "Bahnschrift SemiBold"

; Welcome/finish page and header colours (MUI2 reads these)
!define MUI_BGCOLOR   "${TC_BG}"
!define MUI_TEXTCOLOR "${TC_TEXT}"

; Paint the outer window once it exists (runs in normal and passive /P mode, not in silent /S)
!define MUI_CUSTOMFUNCTION_GUIINIT   TcGuiInit
!define MUI_CUSTOMFUNCTION_UNGUIINIT un.TcGuiInit

; Welcome / finish page wording (installer is English only)
!define MUI_WELCOMEPAGE_TITLE "TARKOV COMPANION"
!define MUI_WELCOMEPAGE_TEXT "Squad field kit for quests, maps and raids.$\r$\n$\r$\nThis installs Tarkov Companion ${VERSION} for your Windows user. No admin rights needed.$\r$\n$\r$\n$_CLICK"
!define MUI_FINISHPAGE_TITLE "KIT DEPLOYED"
!define MUI_FINISHPAGE_TEXT "Tarkov Companion is installed and will keep itself up to date.$\r$\n$\r$\nGood hunting."
