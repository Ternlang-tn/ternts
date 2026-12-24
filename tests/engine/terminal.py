# What a program sees of a real terminal: terminal.py ENGINE runs tests/terminal/*.js by it and by node, each on a terminal of its
# own, types the same keys, changes the terminal's size, and compares all that was written.
import fcntl, glob, os, pty, select, struct, sys, termios, time

def run(exe, file, steps):
    pid, fd = pty.fork()
    if pid == 0:
        os.environ.update(TERM='xterm-256color'); [os.environ.pop(k, None) for k in ('COLORTERM', 'NO_COLOR', 'FORCE_COLOR', 'TERM_PROGRAM', 'CI', 'TMUX')]
        os.execvp(exe, [exe, file])
    fcntl.ioctl(fd, termios.TIOCSWINSZ, struct.pack('HHHH', 20, 60, 0, 0))
    got = b''; i = 0; end = time.time() + 15
    def read(until):
        nonlocal got
        while time.time() < min(until, end):
            if select.select([fd], [], [], 0.02)[0]:
                try: x = os.read(fd, 65536)
                except OSError: return False
                if not x: return False
                got += x
        return True
    while b'ready' not in got and read(time.time() + 0.05) and time.time() < end: pass
    for s in steps:
        if isinstance(s, tuple): fcntl.ioctl(fd, termios.TIOCSWINSZ, struct.pack('HHHH', *s, 0, 0))
        else:
            try: os.write(fd, s)
            except OSError: break
        if not read(time.time() + 0.12): break
    while read(time.time() + 0.05) and time.time() < end: pass
    raw = termios.tcgetattr(fd)[3] & termios.ICANON                # (is it as it was?)
    os.close(fd); _, status = os.waitpid(pid, 0)
    return got, status, bool(raw)

bad = 0; here = os.path.dirname(os.path.abspath(__file__))
for file in sorted(glob.glob(here + '/terminal/*.js')):
    steps = eval(open(file).readline()[3:]); a, b = run('node', file, steps), run(sys.argv[1], file, steps)
    if a == b: print(os.path.basename(file), 'ok', len(a[0]), 'bytes'); continue
    bad = 1; print(os.path.basename(file), 'DIFFERS'); print('node', a[1:], repr(a[0].decode())); print('ours', b[1:], repr(b[0].decode()))
sys.exit(bad)
