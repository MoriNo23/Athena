package com.morino23.athena.core

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class AppUpdateTest {
    @Test
    fun `patch minor and major ordering follow semver`() {
        assertTrue(AppUpdate.compare("2.1.36", "2.1.37") < 0)
        assertTrue(AppUpdate.compare("2.1.37", "2.2.0") < 0)
        assertTrue(AppUpdate.compare("2.9.99", "3.0.0") < 0)
        assertEquals(0, AppUpdate.compare("v2.1.37", "2.1.37"))
        assertTrue(AppUpdate.compare("2.1.37", "2.1.36") > 0)
    }

    @Test
    fun `debug prerelease sorts below the stable release`() {
        assertTrue(AppUpdate.isUpdateAvailable("2.1.37-debug", "2.1.37"))
        assertFalse(AppUpdate.isUpdateAvailable("2.1.37", "2.1.37"))
        assertFalse(AppUpdate.isUpdateAvailable("2.1.38", "2.1.37"))
        assertTrue(AppUpdate.isUpdateAvailable("2.1.36", "2.1.37"))
    }

    @Test
    fun `malformed versions never offer an update`() {
        assertNull(AppUpdate.parse("2.1"))
        assertNull(AppUpdate.parse("dos.uno.tres"))
        assertFalse(AppUpdate.isUpdateAvailable("2.1.36", "nightly"))
    }

    @Test
    fun `only the house apk asset is selected`() {
        val names = listOf(
            "Athena-2.1.37-linux-x64.tar.gz",
            "athena_2.1.37_amd64.deb",
            "Athena-v2.1.37.apk",
            "Athena-v2.1.37.apk.sha256",
        )
        assertEquals("Athena-v2.1.37.apk", AppUpdate.selectApkAsset(names))
        assertNull(AppUpdate.selectApkAsset(listOf("Athena-v2.1.37.apk.sha256")))
        assertEquals("Athena-v2.1.37.apk", AppUpdate.apkAssetName("2.1.37"))
    }
}
