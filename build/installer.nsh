!macro customCheckAppRunning
  StrCpy $R1 0
  ${nsProcess::FindProcess} "${APP_EXECUTABLE_FILENAME}" $R0
  ${if} $R0 == 0
  ${andIfNot} ${isUpdated}
    MessageBox MB_OKCANCEL|MB_ICONEXCLAMATION "$(appRunning)" /SD IDOK IDOK +2
    Quit
    StrCpy $R1 40
  ${endIf}
  ${doWhile} $R0 == 0
    ${if} $R1 == 40
      ReadEnvStr $R2 USERNAME
      nsExec::Exec `"$SYSDIR\taskkill.exe" /F /T /IM "${APP_EXECUTABLE_FILENAME}" /FI "USERNAME eq $R2"`
      Pop $R0
    ${endIf}
    ${if} $R1 > 60
      MessageBox MB_OK|MB_ICONEXCLAMATION "$(appCannotBeClosed)" /SD IDOK
      Quit
    ${endIf}
    Sleep 250
    IntOp $R1 $R1 + 1
    ${nsProcess::FindProcess} "${APP_EXECUTABLE_FILENAME}" $R0
  ${loop}
!macroend

!macro customInit
  ${if} ${isUpdated}
  ${andIf} ${Silent}
    DeleteRegValue HKCU "${UNINSTALL_REGISTRY_KEY}" UninstallString
  ${endIf}
!macroend

!macro customInstall
  nsExec::Exec 'icacls "$INSTDIR" /grant *S-1-15-2-1:(OI)(CI)(RX) /Q'
  ${if} ${isUpdated}
  ${andIf} ${FileExists} "$APPDATA\${PRODUCT_NAME}\updates\reopen"
    Delete "$APPDATA\${PRODUCT_NAME}\updates\reopen"
    ${ifNot} ${isForceRun}
      Exec '"$INSTDIR\${APP_EXECUTABLE_FILENAME}" --updated'
    ${endIf}
  ${endIf}
!macroend
