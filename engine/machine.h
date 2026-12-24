// What js/machine.tn asks of the system: terminals, the machine, the user. Every answer is text, its parts apart by
// tabs and its rows by newlines, in a buffer of the thread's own until its next question.
#include "unix.h"
#include <pthread.h>
#include <stdarg.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

__attribute__((weak)) _Thread_local char *js_said;
__attribute__((weak)) _Thread_local size_t js_said_n, js_said_cap;
static void js_say(const char *form, ...) {
    va_list a; va_start(a, form); int n = vsnprintf(NULL, 0, form, a); va_end(a);
    if (js_said_n + (size_t)n + 1 > js_said_cap) { js_said_cap = (js_said_n + (size_t)n + 1) * 2; js_said = realloc(js_said, js_said_cap); if (!js_said) abort(); }
    va_start(a, form); vsnprintf(js_said + js_said_n, (size_t)n + 1, form, a); va_end(a); js_said_n += (size_t)n;
}

#if !defined(_WIN32) && !defined(__wasm__)
#include <arpa/inet.h>
#include <dlfcn.h>
#include <grp.h>
#include <ifaddrs.h>
#include <net/if.h>
#include <netinet/in.h>
#include <pwd.h>
#include <signal.h>
#include <termios.h>
#include <time.h>
#include <unistd.h>
#include <sys/ioctl.h>
#include <sys/resource.h>
#include <sys/socket.h>
#include <sys/stat.h>
#include <sys/utsname.h>
#ifdef __APPLE__
#include <mach/mach.h>
#include <mach/mach_host.h>
#include <net/if_dl.h>
#include <sys/sysctl.h>
#else
#include <netpacket/packet.h>
#ifdef __GLIBC__
#include <gnu/libc-version.h>
#endif
#endif

// ---- terminals: the way each was, to be put back when the program ends, however it does
__attribute__((weak)) struct termios js_was; __attribute__((weak)) int js_was_fd = -1;
static void js_tty_reset(void) { if (js_was_fd >= 0) { tcsetattr(js_was_fd, TCSANOW, &js_was); js_was_fd = -1; } }
static void js_tty_killed(int sig) { js_tty_reset(); signal(sig, SIG_DFL); raise(sig); }
static int js_tty_mode(int fd, int raw) {
    struct termios t; if (tcgetattr(fd, &t)) return errno;
    if (js_was_fd < 0) { js_was = t; js_was_fd = fd; int l[] = { SIGINT, SIGTERM, SIGHUP }; for (int i = 0; i < 3; i++) { struct sigaction a; if (!sigaction(l[i], NULL, &a) && a.sa_handler == SIG_DFL) signal(l[i], js_tty_killed); } }
    if (!raw) t = js_was;
    else { t = js_was; t.c_iflag &= ~(tcflag_t)(BRKINT | ICRNL | INPCK | ISTRIP | IXON); t.c_oflag |= ONLCR; t.c_cflag |= CS8; t.c_lflag &= ~(tcflag_t)(ECHO | ICANON | IEXTEN | ISIG); t.c_cc[VMIN] = 1; t.c_cc[VTIME] = 0; }
    return tcsetattr(fd, TCSADRAIN, &t) ? errno : 0;
}

static void js_cpus(void) {
#ifdef __APPLE__
    char model[256] = "unknown"; size_t n = sizeof model; sysctlbyname("machdep.cpu.brand_string", model, &n, NULL, 0);
    uint64_t hz = 0; n = sizeof hz; if (sysctlbyname("hw.cpufrequency", &hz, &n, NULL, 0) || !hz) hz = 2400000000ull;
    natural_t count; mach_msg_type_number_t got; processor_cpu_load_info_t l; uint64_t ms = 1000 / (uint64_t)sysconf(_SC_CLK_TCK);
    if (host_processor_info(mach_host_self(), PROCESSOR_CPU_LOAD_INFO, &count, (processor_info_array_t *)&l, &got) != KERN_SUCCESS) return;
    for (natural_t i = 0; i < count; i++) js_say("%s\t%llu\t%llu\t%llu\t%llu\t%llu\t0\n", model, (unsigned long long)(hz / 1000000), (unsigned long long)l[i].cpu_ticks[0] * ms, (unsigned long long)l[i].cpu_ticks[3] * ms, (unsigned long long)l[i].cpu_ticks[1] * ms, (unsigned long long)l[i].cpu_ticks[2] * ms);
    vm_deallocate(mach_task_self(), (vm_address_t)l, got * sizeof(integer_t));
#else
    FILE *f = fopen("/proc/stat", "r"), *g = fopen("/proc/cpuinfo", "r"); char line[1024], model[256] = "unknown"; unsigned long long ms = 1000 / (unsigned long long)sysconf(_SC_CLK_TCK);
    if (g) { while (fgets(line, sizeof line, g)) if (!strncmp(line, "model name", 10)) { char *p = strchr(line, ':'); if (p) { snprintf(model, sizeof model, "%s", p + 2); model[strcspn(model, "\n")] = 0; } break; } fclose(g); }
    if (!f) return;
    while (fgets(line, sizeof line, f)) {
        int k; unsigned long long u, n, s, i, io, q; if (sscanf(line, "cpu%d %llu %llu %llu %llu %llu %llu", &k, &u, &n, &s, &i, &io, &q) != 7) continue;
        char at[96]; unsigned long long hz = 0; snprintf(at, sizeof at, "/sys/devices/system/cpu/cpu%d/cpufreq/scaling_cur_freq", k); FILE *c = fopen(at, "r"); if (c) { if (fscanf(c, "%llu", &hz) != 1) hz = 0; fclose(c); }
        js_say("%s\t%llu\t%llu\t%llu\t%llu\t%llu\t%llu\n", model, hz / 1000, u * ms, n * ms, s * ms, i * ms, q * ms);
    }
    fclose(f);
#endif
}

static void js_faces(void) {
    struct ifaddrs *l, *a, *b; char at[INET6_ADDRSTRLEN], mask[INET6_ADDRSTRLEN]; if (getifaddrs(&l)) return;
    for (a = l; a; a = a->ifa_next) {
        if (!a->ifa_addr || !(a->ifa_flags & IFF_UP) || !(a->ifa_flags & IFF_RUNNING)) continue;
        int six = a->ifa_addr->sa_family == AF_INET6; if (!six && a->ifa_addr->sa_family != AF_INET) continue;
        unsigned char mac[6] = { 0 }; unsigned scope = 0; at[0] = mask[0] = 0;
        if (six) { struct sockaddr_in6 *s = (void *)a->ifa_addr; inet_ntop(AF_INET6, &s->sin6_addr, at, sizeof at); scope = s->sin6_scope_id; if (a->ifa_netmask) inet_ntop(AF_INET6, &((struct sockaddr_in6 *)a->ifa_netmask)->sin6_addr, mask, sizeof mask); }
        else { inet_ntop(AF_INET, &((struct sockaddr_in *)a->ifa_addr)->sin_addr, at, sizeof at); if (a->ifa_netmask) inet_ntop(AF_INET, &((struct sockaddr_in *)a->ifa_netmask)->sin_addr, mask, sizeof mask); }
        for (b = l; b; b = b->ifa_next) {
            if (!b->ifa_addr || strcmp(b->ifa_name, a->ifa_name)) continue;
#ifdef __APPLE__
            if (b->ifa_addr->sa_family == AF_LINK) { struct sockaddr_dl *d = (void *)b->ifa_addr; if (d->sdl_alen == 6) memcpy(mac, LLADDR(d), 6); }
#else
            if (b->ifa_addr->sa_family == AF_PACKET) memcpy(mac, ((struct sockaddr_ll *)b->ifa_addr)->sll_addr, 6);
#endif
        }
        js_say("%s\t%d\t%s\t%s\t%02x:%02x:%02x:%02x:%02x:%02x\t%d\t%u\n", a->ifa_name, six ? 6 : 4, at, mask, mac[0], mac[1], mac[2], mac[3], mac[4], mac[5], !!(a->ifa_flags & IFF_LOOPBACK), scope);
    }
    freeifaddrs(l);
}

static void js_numbers(void) {                        // this system's numbers for what has the same name everywhere
#define E(x) js_say("e\t" #x "\t%d\n", x);
#define D(x) js_say("d\t" #x "\t%d\n", x);
    E(E2BIG) E(EACCES) E(EADDRINUSE) E(EADDRNOTAVAIL) E(EAFNOSUPPORT) E(EAGAIN) E(EALREADY) E(EBADF) E(EBADMSG) E(EBUSY) E(ECANCELED) E(ECHILD) E(ECONNABORTED) E(ECONNREFUSED) E(ECONNRESET) E(EDEADLK) E(EDESTADDRREQ) E(EDOM) E(EDQUOT) E(EEXIST) E(EFAULT) E(EFBIG) E(EHOSTUNREACH) E(EIDRM) E(EILSEQ) E(EINPROGRESS) E(EINTR) E(EINVAL) E(EIO) E(EISCONN) E(EISDIR) E(ELOOP) E(EMFILE) E(EMLINK) E(EMSGSIZE) E(EMULTIHOP) E(ENAMETOOLONG) E(ENETDOWN) E(ENETRESET) E(ENETUNREACH) E(ENFILE) E(ENOBUFS) E(ENODATA) E(ENODEV) E(ENOENT) E(ENOEXEC) E(ENOLCK) E(ENOLINK) E(ENOMEM) E(ENOMSG) E(ENOPROTOOPT) E(ENOSPC) E(ENOSR) E(ENOSTR) E(ENOSYS) E(ENOTCONN) E(ENOTDIR) E(ENOTEMPTY) E(ENOTSOCK) E(ENOTSUP) E(ENOTTY) E(ENXIO) E(EOPNOTSUPP) E(EOVERFLOW) E(EPERM) E(EPIPE) E(EPROTO) E(EPROTONOSUPPORT) E(EPROTOTYPE) E(ERANGE) E(EROFS) E(ESPIPE) E(ESRCH) E(ESTALE) E(ETIME) E(ETIMEDOUT) E(ETXTBSY) E(EWOULDBLOCK) E(EXDEV)
    D(RTLD_LAZY) D(RTLD_NOW) D(RTLD_GLOBAL) D(RTLD_LOCAL)
#ifdef RTLD_DEEPBIND
    D(RTLD_DEEPBIND)
#endif
#ifdef __GLIBC__
    js_say("g\tglibc\t%s\n", gnu_get_libc_version());
#endif
#define M(x) js_say("m\t" #x "\t%d\n", x);            /* (libuv's errors that os.constants doesn't have) */
    M(ESHUTDOWN) M(EHOSTDOWN) M(ESOCKTNOSUPPORT)
#ifdef EFTYPE
    M(EFTYPE)
#endif
#ifdef ENONET
    M(ENONET)
#endif
#ifdef EREMOTEIO
    M(EREMOTEIO)
#endif
#ifdef EUNATCH
    M(EUNATCH)
#endif
}

static const char *js_machine(int64_t what, int64_t a, int64_t b, const char *s) {
    js_said_n = 0; js_say("");
    switch (what) {
    case 0: js_say("%d", isatty((int)a)); break;
    case 1: js_say("%d", js_tty_mode((int)a, (int)b)); break;
    case 2: { struct winsize w; if (!ioctl((int)a, TIOCGWINSZ, &w)) js_say("%d\t%d", w.ws_col, w.ws_row); break; }
    case 3: { struct utsname u; if (!uname(&u)) js_say("%s\t%s\t%s\t%s\t%s", u.sysname, u.release, u.version, u.machine, u.nodename); break; }
    case 4: {
        unsigned long long all = (unsigned long long)sysconf(_SC_PHYS_PAGES) * (unsigned long long)sysconf(_SC_PAGESIZE), idle = 0;
#ifdef __APPLE__
        vm_statistics_data_t v; mach_msg_type_number_t n = sizeof v / sizeof(integer_t); if (host_statistics(mach_host_self(), HOST_VM_INFO, (host_info_t)&v, &n) == KERN_SUCCESS) idle = (unsigned long long)v.free_count * (unsigned long long)sysconf(_SC_PAGESIZE);
#else
        FILE *f = fopen("/proc/meminfo", "r"); char line[256]; unsigned long long k; if (f) { while (fgets(line, sizeof line, f)) if (sscanf(line, "MemAvailable: %llu", &k) == 1) idle = k * 1024; fclose(f); }
#endif
        js_say("%llu\t%llu", all, idle); break;
    }
    case 5: { double l[3] = { 0 }; if (getloadavg(l, 3) == 3) js_say("%.17g\t%.17g\t%.17g", l[0], l[1], l[2]); break; }
    case 6: {
#ifdef __APPLE__
        struct timeval t; size_t n = sizeof t; int l[] = { CTL_KERN, KERN_BOOTTIME }; if (!sysctl(l, 2, &t, &n, NULL, 0)) js_say("%lld", (long long)(time(NULL) - t.tv_sec));
#else
        struct timespec t; clock_gettime(CLOCK_BOOTTIME, &t); js_say("%lld.%02ld", (long long)t.tv_sec, t.tv_nsec / 10000000);
#endif
        break;
    }
    case 7: { struct passwd p, *r = NULL; char room[4096]; getpwuid_r(geteuid(), &p, room, sizeof room, &r); if (r) js_say("%s\t%u\t%u\t%s\t%s", p.pw_name, (unsigned)p.pw_uid, (unsigned)p.pw_gid, p.pw_dir, p.pw_shell); break; }
    case 8: js_cpus(); break;
    case 9: js_faces(); break;
    case 10: errno = 0; { int n = getpriority(PRIO_PROCESS, (id_t)a); js_say("%d\t%d", errno, n); } break;
    case 11: js_say("%d", setpriority(PRIO_PROCESS, (id_t)a, (int)b) ? errno : 0); break;
    case 12: { gid_t l[256]; int n = getgroups(256, l), own = 0; for (int i = 0; i < n; i++) { js_say("%s%u", i ? "\t" : "", (unsigned)l[i]); own |= l[i] == getegid(); } if (!own) js_say("%s%u", n > 0 ? "\t" : "", (unsigned)getegid()); break; }
    case 13: {                                        // who the process runs as: by number, or by name in s
        int64_t id = b; if (s[0]) { if (a & 1) { struct group *g = getgrnam(s); if (!g) { js_say("-1"); break; } id = g->gr_gid; } else { struct passwd *p = getpwnam(s); if (!p) { js_say("-1"); break; } id = p->pw_uid; } }
        int r = a == 0 ? setuid((uid_t)id) : a == 1 ? setgid((gid_t)id) : a == 2 ? seteuid((uid_t)id) : setegid((gid_t)id); js_say("%d", r ? errno : 0); break;
    }
    case 14: { mode_t was = umask(a < 0 ? 0 : (mode_t)a); if (a < 0) umask(was); js_say("%d", (int)was); break; }
    case 15: {
        struct rusage u; getrusage(a ? RUSAGE_CHILDREN : RUSAGE_SELF, &u); long k = 1;
#ifdef __APPLE__
        k = 1024;
#endif
        js_say("%lld\t%lld\t%ld\t%ld\t%ld\t%ld\t%ld\t%ld\t%ld\t%ld\t%ld\t%ld\t%ld\t%ld\t%ld\t%ld", (long long)u.ru_utime.tv_sec * 1000000 + u.ru_utime.tv_usec, (long long)u.ru_stime.tv_sec * 1000000 + u.ru_stime.tv_usec, u.ru_maxrss / k, u.ru_ixrss, u.ru_idrss, u.ru_isrss, u.ru_minflt, u.ru_majflt, u.ru_nswap, u.ru_inblock, u.ru_oublock, u.ru_msgsnd, u.ru_msgrcv, u.ru_nsignals, u.ru_nvcsw, u.ru_nivcsw);
        break;
    }
    case 16: js_numbers(); break;
    case 17: {                                        // this thread's own time
#ifdef __APPLE__
        thread_basic_info_data_t t; mach_msg_type_number_t n = THREAD_BASIC_INFO_COUNT; mach_port_t me = mach_thread_self();
        if (thread_info(me, THREAD_BASIC_INFO, (thread_info_t)&t, &n) == KERN_SUCCESS) js_say("%lld\t%lld", (long long)t.user_time.seconds * 1000000 + t.user_time.microseconds, (long long)t.system_time.seconds * 1000000 + t.system_time.microseconds);
        mach_port_deallocate(mach_task_self(), me);
#else
        struct rusage u; getrusage(RUSAGE_THREAD, &u); js_say("%lld\t%lld", (long long)u.ru_utime.tv_sec * 1000000 + u.ru_utime.tv_usec, (long long)u.ru_stime.tv_sec * 1000000 + u.ru_stime.tv_usec);
#endif
        break;
    }
    case 18: {                                        // how much memory this process has now
        long long now = 0;
#ifdef __APPLE__
        mach_task_basic_info_data_t t; mach_msg_type_number_t n = MACH_TASK_BASIC_INFO_COUNT;
        if (task_info(mach_task_self(), MACH_TASK_BASIC_INFO, (task_info_t)&t, &n) == KERN_SUCCESS) now = (long long)t.resident_size;
#else
        FILE *f = fopen("/proc/self/statm", "r"); long long all;
        if (f) { if (fscanf(f, "%lld %lld", &all, &now) == 2) now *= sysconf(_SC_PAGESIZE); fclose(f); }
#endif
        js_say("%lld", now); break;
    }
    }
    return js_said;
}
#else
static void js_tty_reset(void) {}
static const char *js_machine(int64_t what, int64_t a, int64_t b, const char *s) { (void)what; (void)a; (void)b; (void)s; return ""; }
#endif
