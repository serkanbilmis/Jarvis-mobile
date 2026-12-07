Pod::Spec.new do |s|
  s.name           = 'JarvisSystem'
  s.version        = '1.0.0'
  s.summary        = 'JARVIS sistem modülü: donanım, telemetri, AlarmKit, fener, uygulama açma'
  s.description    = s.summary
  s.author         = 'JARVIS'
  s.homepage       = 'https://example.invalid/jarvis'
  s.license        = { :type => 'MIT' }
  s.platforms      = { :ios => '16.4' }
  s.source         = { :git => '' }
  s.static_framework = true

  s.dependency 'ExpoModulesCore'
  # AlarmKit yalnızca iOS 26+'da var: zayıf bağlanır, eski iOS'ta uygulama yine açılır
  s.weak_frameworks = 'AlarmKit'

  s.pod_target_xcconfig = {
    'DEFINES_MODULE' => 'YES',
    'SWIFT_COMPILATION_MODE' => 'wholemodule'
  }
  s.source_files = '**/*.{h,m,swift}'
end
