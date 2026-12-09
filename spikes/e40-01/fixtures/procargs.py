"""Read another process's initial argv + environment on macOS through sysctl(KERN_PROCARGS2), without the
setuid /bin/ps. Usage: python3 -I procargs.py <pid>. Prints the raw NUL-separated strings with NULs turned into
newlines, or "ERR <errno>" on failure. Spike code for E40-01.
"""
import ctypes
import ctypes.util
import sys

CTL_KERN, KERN_ARGMAX, KERN_PROCARGS2 = 1, 8, 49
libc = ctypes.CDLL(ctypes.util.find_library("c"), use_errno=True)


def sysctl(mib, size):
    arr = (ctypes.c_int * len(mib))(*mib)
    buf = ctypes.create_string_buffer(size)
    ln = ctypes.c_size_t(size)
    if libc.sysctl(arr, len(mib), buf, ctypes.byref(ln), None, 0) != 0:
        return None, ctypes.get_errno()
    return buf.raw[: ln.value], 0


def main():
    pid = int(sys.argv[1])
    raw, err = sysctl([CTL_KERN, KERN_ARGMAX], ctypes.sizeof(ctypes.c_int))
    argmax = int.from_bytes(raw, sys.byteorder) if raw else 1 << 20
    raw, err = sysctl([CTL_KERN, KERN_PROCARGS2, pid], argmax)
    if raw is None:
        print(f"ERR {err}")
        return
    sys.stdout.write(raw[4:].replace(b"\0", b"\n").decode("utf-8", "replace"))


main()
