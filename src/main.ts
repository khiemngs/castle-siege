import { Game } from './game/Game';

const $ = (id: string) => document.getElementById(id)!;
const params = new URLSearchParams(location.search);
let quality: 'low' | 'high' = params.get('q') === 'low' ? 'low' : 'high';
let difficulty = 'knight';

function seg(id: string, cb: (v: string) => void) {
  const el = $(id);
  el.querySelectorAll('button').forEach((b) =>
    b.addEventListener('click', () => {
      el.querySelectorAll('button').forEach((o) => o.classList.toggle('on', o === b));
      cb(b.dataset.v!);
    }),
  );
}

seg('difficulty', (v) => (difficulty = v));
seg('quality', (v) => {
  if (v === quality) return;
  const u = new URL(location.href);
  u.searchParams.set('q', v);
  location.href = u.toString();
});
$('quality').querySelectorAll('button').forEach((b) => b.classList.toggle('on', b.dataset.v === quality));

const game = new Game($('app'), quality);
(window as unknown as { game: Game }).game = game;
game.loop();
$('loading').classList.add('hidden');

const lock = () =>
  void game.input.lock().then((ok) => {
    if (!ok && game.state === 'playing') {
      game.paused = true;
      $('pause').classList.remove('hidden');
    }
  });

$('start').addEventListener('click', () => {
  game.sfx.init();
  $('menu').classList.add('hidden');
  game.start(difficulty);
  lock();
});

game.input.onLockChange = (locked) => {
  if (!locked && game.state === 'playing') {
    game.paused = true;
    $('pause').classList.remove('hidden');
  }
  if (locked) {
    game.paused = false;
    $('pause').classList.add('hidden');
  }
};

$('resume').addEventListener('click', lock);
game.renderer.domElement.addEventListener('click', () => {
  if (game.state === 'playing' && !game.input.locked) lock();
});
($('sens') as HTMLInputElement).addEventListener('input', (e) => (game.sensitivity = +(e.target as HTMLInputElement).value));
($('vol') as HTMLInputElement).addEventListener('input', (e) => game.sfx.setVolume(+(e.target as HTMLInputElement).value));
$('quit').addEventListener('click', () => location.reload());
$('next-wave').addEventListener('click', () => {
  game.nextWave();
  lock();
});
$('restart').addEventListener('click', () => {
  $('over').classList.add('hidden');
  game.start(difficulty);
  lock();
});
