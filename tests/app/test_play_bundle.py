"""Examples of bundles that a phone walk alone cannot check."""
from unittest import TestCase

from play_bundle import check_manifest, check_libraries, check_segments


MANIFEST = """<manifest xmlns:android="http://schemas.android.com/apk/res/android"
    package="app.tabiki" android:versionCode="17" android:versionName="1.2.3">
    <uses-sdk android:targetSdkVersion="37"/>
    <uses-permission android:name="android.permission.ACCESS_NETWORK_STATE"/>
    <uses-permission android:name="android.permission.INTERNET"/>
    <application/>
</manifest>"""


class PlayBundle(TestCase):
    def test_only_androidx_may_add_its_own_signature_permission(self):
        name = "app.tabiki.DYNAMIC_RECEIVER_NOT_EXPORTED_PERMISSION"
        rights = f'<permission android:name="{name}" android:protectionLevel="signature"/>'
        rights += f'<uses-permission android:name="{name}"/>'
        private = MANIFEST.replace("<application", rights + "<application")
        check_manifest(private, "17", "1.2.3")
        check_manifest(private.replace("signature", "0x00000002"), "17", "1.2.3")
        with self.assertRaises(ValueError):
            check_manifest(private.replace("signature", "normal"), "17", "1.2.3")

    def test_manifest_of_the_store_app(self):
        check_manifest(MANIFEST, "17", "1.2.3")
        for change in [
            MANIFEST.replace("app.tabiki", "app.tabiki.test"),
            MANIFEST.replace("37", "35"),
            MANIFEST.replace("17", "16"),
            MANIFEST.replace("1.2.3", "1.2.2"),
            MANIFEST.replace("<application", '<application android:debuggable="true"'),
            MANIFEST.replace(
                "<application", '<uses-permission-sdk-23 android:name="CAMERA"/><application'
            ),
        ]:
            with self.subTest(change=change), self.assertRaises(ValueError):
                check_manifest(change, "17", "1.2.3")

    def test_each_32_bit_library_needs_its_partner(self):
        names = {"arm64-v8a/libsqliteJni.so", "x86_64/libsqliteJni.so"}
        check_libraries(names)
        for wrong in [
            set(),
            {"x86_64/libsqliteJni.so"},
            names | {"x86/extra.so"},
            names | {"armeabi-v7a/extra.so"},
        ]:
            with self.subTest(wrong=wrong), self.assertRaises(ValueError):
                check_libraries(wrong)

    def test_every_load_segment_needs_16_kb(self):
        good = "  LOAD 0x0000 0x0000 0x0000 0x1000 0x1000 R E 0x4000"
        check_segments(good)
        for wrong in ["", good + "\n" + good.replace("0x4000", "0x1000")]:
            with self.assertRaises(ValueError):
                check_segments(wrong)
