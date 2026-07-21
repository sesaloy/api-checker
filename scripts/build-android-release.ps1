$ErrorActionPreference = 'Stop'

function Resolve-JavaHome {
  if ($env:JAVA_HOME -and (Test-Path -LiteralPath (Join-Path $env:JAVA_HOME 'bin\java.exe'))) {
    return $env:JAVA_HOME
  }

  $candidate = Get-ChildItem -LiteralPath (Join-Path $HOME 'tools') -Directory -Filter 'microsoft-jdk-17*' -ErrorAction SilentlyContinue |
    Sort-Object Name -Descending |
    ForEach-Object {
      Get-ChildItem -LiteralPath $_.FullName -Directory -Filter 'jdk-*' -ErrorAction SilentlyContinue
    } |
    Select-Object -First 1
  if (!$candidate) {
    throw 'JDK 17 not found. Set JAVA_HOME or extract Microsoft OpenJDK 17 under ~/tools.'
  }
  return $candidate.FullName
}

function Resolve-AndroidHome {
  foreach ($candidate in @($env:ANDROID_HOME, $env:ANDROID_SDK_ROOT, (Join-Path $HOME 'tools\android-sdk'))) {
    if ($candidate -and (Test-Path -LiteralPath (Join-Path $candidate 'platform-tools\adb.exe'))) {
      return $candidate
    }
  }
  throw 'Android SDK not found. Set ANDROID_HOME.'
}

$env:JAVA_HOME = Resolve-JavaHome
$env:ANDROID_HOME = Resolve-AndroidHome
$env:ANDROID_SDK_ROOT = $env:ANDROID_HOME
$env:NODE_ENV = 'production'
$env:Path = "$env:JAVA_HOME\bin;$env:ANDROID_HOME\platform-tools;$env:Path"

& npx expo prebuild --platform android --no-install --clean
if ($LASTEXITCODE -ne 0) { throw 'Expo prebuild failed.' }

& .\android\gradlew.bat -p android assembleRelease
if ($LASTEXITCODE -ne 0) { throw 'Gradle assembleRelease failed.' }

$apk = Resolve-Path -LiteralPath '.\android\app\build\outputs\apk\release\app-release.apk'
Write-Output "Android release APK: $apk"
