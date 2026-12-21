package com.morino23.athena.data

import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob

/**
 * Process-wide IO scope for cleanup work that must outlive a screen, such as
 * releasing a native PDF renderer after the reader was disposed while a
 * blocking page render was still in flight.
 */
internal object AppIoScope {
    val scope: CoroutineScope = CoroutineScope(SupervisorJob() + Dispatchers.IO)
}
