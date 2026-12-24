# Compiles the add-ons here with Node's own headers, and compares what the scripts print with Node's output.
S=${JS_OUT:?}; J=${1:-$S/js/js}; cd "$(dirname "$0")"; mkdir -p $S/addon; H=$(dirname $(dirname $(node -p process.execPath)))/include/node
[ "$(uname)" = Darwin ] && L="-undefined dynamic_lookup"
cc -std=gnu11 -Wall -Wextra -include $H/node_api.h -DNAPI_VERSION=10 -I../../js -c ../../js/napi.c -o $S/addon/napi.o || exit 1     # (napi.c has declarations of its own: they must agree)
for n in addon old; do cc -std=gnu11 -Wall -Wextra -O1 -shared -fPIC $L -I$H $n.c -o $S/addon/$n.node -lpthread || exit 1; done
for t in main ${LOOP:+uncaught}; do             # (LOOP=1: with an engine whose process has uncaughtException)
  node --expose-gc --no-warnings $t.js $S/addon > $S/addon/$t.want 2> $S/addon/$t.want.err
  perl -e 'alarm 120; exec @ARGV' $J $t.js $S/addon > $S/addon/$t.out 2> $S/addon/$t.err; r=$?
  diff $S/addon/$t.want $S/addon/$t.out > $S/addon/$t.diff
  if [ $r = 0 ] && [ ! -s $S/addon/$t.diff ]; then echo "addon $t ok"; else echo "addon $t DIFFERS ($r)"; head -c ${N:-6000} $S/addon/$t.diff; head -c 1500 $S/addon/$t.err; fi
done
# Ten times as many must not take more memory (what is over 10 MB more counts as growing).
peak() { if [ "$(uname)" = Darwin ]; then /usr/bin/time -l "$@" 2>&1 >/dev/null | awk '/maximum resident/ { print int($1 / 1048576) }'; else /usr/bin/time -v "$@" 2>&1 >/dev/null | awk '/Maximum resident/ { print int($6 / 1024) }'; fi; }
for w in "wraps 100000 1000000" "buffers 3000 30000"; do set -- $w; a=$(peak $J memory.js $S/addon $1 $2); b=$(peak $J memory.js $S/addon $1 $3)
  if [ "$b" -le $((a + 10)) ]; then echo "addon memory of $1 ok ($a MB, $b MB)"; else echo "addon memory of $1 GROWS ($a MB, $b MB)"; fi; done
