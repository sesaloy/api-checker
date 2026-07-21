$ErrorActionPreference = 'Stop'

$adbCommand = Get-Command adb -ErrorAction SilentlyContinue
if (!$adbCommand) {
  $fallback = Join-Path $HOME 'tools\android-sdk\platform-tools\adb.exe'
  if (!(Test-Path -LiteralPath $fallback)) {
    throw 'adb not found. Set ANDROID_HOME or place Android SDK under ~/tools/android-sdk.'
  }
  $adb = $fallback
} else {
  $adb = $adbCommand.Source
}

$apk = Resolve-Path -LiteralPath '.\android\app\build\outputs\apk\debug\app-debug.apk' -ErrorAction SilentlyContinue
if (!$apk) {
  throw 'Debug APK not found. Run npm run build:android:local first.'
}

$devices = & $adb devices | Select-String "\tdevice$"
if (!$devices) {
  throw 'No authorized Android device. Connect USB and allow debugging on the device.'
}

& $adb install -r $apk.Path
if ($LASTEXITCODE -ne 0) { throw 'APK installation failed.' }

& $adb shell monkey -p app.relaycheckup.mobile -c android.intent.category.LAUNCHER 1
if ($LASTEXITCODE -ne 0) { throw 'APK installed, but automatic launch failed.' }
