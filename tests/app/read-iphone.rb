# A test target in the copy of the project on this runner only.
require 'xcodeproj'
project = Xcodeproj::Project.open('ios/App/App.xcodeproj')
app = project.targets.find { |t| t.name == 'App' }
reader = project.new_target(:ui_test_bundle, 'ReadTabiki', :ios, '16.0')
reader.add_dependency(app)
reader.add_file_references([project.main_group.new_file('../../tests/app/ReadTabiki.swift')])
reader.build_configurations.each do |c|
  c.build_settings['PRODUCT_NAME'] = 'ReadTabiki'
  c.build_settings['PRODUCT_MODULE_NAME'] = 'ReadTabiki'
  c.build_settings['PRODUCT_BUNDLE_PACKAGE_TYPE'] = 'BNDL'
  c.build_settings['TEST_TARGET_NAME'] = 'App'
  c.build_settings['PRODUCT_BUNDLE_IDENTIFIER'] = 'app.tabiki.test.reader'
  c.build_settings['GENERATE_INFOPLIST_FILE'] = 'YES'
  c.build_settings['TARGETED_DEVICE_FAMILY'] = '1'
  c.build_settings['SWIFT_VERSION'] = '5.0'
end
project.save
scheme = Xcodeproj::XCScheme.new
scheme.configure_with_targets(app, reader)
scheme.save_as(project.path, 'ReadTabiki', true)
