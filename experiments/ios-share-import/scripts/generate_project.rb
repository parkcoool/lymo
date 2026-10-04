#!/usr/bin/env ruby
require 'xcodeproj'
require 'fileutils'
root = File.expand_path('..', __dir__)
path = File.join(root, 'LymoSharePoC.xcodeproj')
FileUtils.rm_rf(path)
project = Xcodeproj::Project.new(path)
project.root_object.attributes['LastUpgradeCheck'] = '2700'
app = project.new_target(:application, 'LymoSharePoC', :ios, '17.0')
extension = project.new_target(:app_extension, 'LymoShareExtension', :ios, '17.0')
app.add_dependency(extension)
embed = app.new_copy_files_build_phase('Embed App Extensions')
embed.dst_subfolder_spec = '13'
embed.add_file_reference(extension.product_reference).settings = { 'ATTRIBUTES' => ['RemoveHeadersOnCopy'] }
shared = Dir[File.join(root, 'Core/Sources/ReceiptCore/*.swift')] + [File.join(root, 'App/SharedContainer.swift')]
files = {}
(shared + Dir[File.join(root, 'App/*.swift')] + Dir[File.join(root, 'ShareExtension/*.swift')]).uniq.each do |file|
  files[file] = project.main_group.new_file(file.delete_prefix(root + '/'))
end
app.add_file_references((shared + [File.join(root, 'App/LymoReceiptApp.swift')]).map { |f| files.fetch(f) })
extension.add_file_references((shared + Dir[File.join(root, 'ShareExtension/*.swift')]).map { |f| files.fetch(f) })
config_ref = project.main_group.new_file('Config/Base.xcconfig')
[app, extension].each do |target|
  target.build_configurations.each do |config|
    config.base_configuration_reference = config_ref
    config.build_settings.merge!({
      'SWIFT_VERSION' => '5.0',
      'TARGETED_DEVICE_FAMILY' => '1,2',
      'GENERATE_INFOPLIST_FILE' => 'NO',
      'CODE_SIGN_STYLE' => 'Automatic',
      'CODE_SIGN_ENTITLEMENTS' => 'Config/AppGroup.entitlements',
      'INFOPLIST_FILE' => target == app ? 'App/Info.plist' : 'ShareExtension/Info.plist',
      'PRODUCT_BUNDLE_IDENTIFIER' => target == app ? '$(LYMO_BUNDLE_PREFIX)' : '$(LYMO_BUNDLE_PREFIX).share',
      'CURRENT_PROJECT_VERSION' => '2',
      'MARKETING_VERSION' => '0.1.0',
      'APPLICATION_EXTENSION_API_ONLY' => 'YES',
      'SWIFT_STRICT_CONCURRENCY' => 'complete'
    })
  end
end
project.save
scheme = Xcodeproj::XCScheme.new
scheme.add_build_target(app)
scheme.set_launch_target(app)
scheme.save_as(path, 'LymoSharePoC', true)
puts 'LymoSharePoC.xcodeproj를 만들었습니다.'
