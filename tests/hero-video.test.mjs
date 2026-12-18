import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const source = readFileSync(new URL('../hero-video.js', import.meta.url), 'utf8');
const settle = () => new Promise(resolve => setImmediate(resolve));
function fixture({ reduced = false, deny = false } = {}) {
    let now = 1000, check, attempts = 0, loads = 0;
    const emitter = props => Object.assign({ listeners: {}, addEventListener(name, fn) { (this.listeners[name] ||= []).push(fn); }, emit(name, event = {}) { this.listeners[name]?.forEach(fn => fn(event)); } }, props);
    const document = emitter({ hidden: false });
    const window = emitter({ innerHeight: 800, setInterval(fn) { check = fn; return 1; }, clearInterval() {} });
    const button = emitter({ hidden: true });
    const section = { getBoundingClientRect: () => ({ top: 0, bottom: 800 }) };
    const video = emitter({ paused: true, currentTime: 0, readyState: 4, error: null, setAttribute() {},
        play() { attempts++; if (deny) return Promise.reject(Object.assign(new Error('blocked'), {name: 'NotAllowedError'})); this.paused = false; return Promise.resolve(); },
        pause() { this.paused = true; }, load() { loads++; this.paused = true; }
    });
    const initialize = vm.runInNewContext(source + '\ninitializeHeroVideo;', {document,window,Date:{now:()=>now},Promise});
    const start = initialize(video, section, button, reduced);
    return {video,button,window,document,section,start,tick(ms=9000){now+=ms;check();},allow(){deny=false;},get attempts(){return attempts;},get loads(){return loads;}};
}
test('la bienvenida inicia silenciosa, inline y en bucle', async()=>{
    const f=fixture();await settle();assert.equal(f.video.paused,false);assert.equal(f.video.muted,true);assert.equal(f.video.playsInline,true);assert.equal(f.video.loop,true);assert.equal(f.button.hidden,true);
});
test('si autoplay se bloquea ofrece una acción y permite reanudar con un toque', async()=>{
    const f=fixture({deny:true});await settle();assert.equal(f.button.hidden,false);
    const initial=f.attempts;f.start();await settle();assert.equal(f.attempts,initial);
    f.allow();f.button.emit('click');await settle();assert.equal(f.video.paused,false);assert.equal(f.button.hidden,true);
});
test('respeta movimiento reducido y permite reproducir por elección explícita', async()=>{
    const f=fixture({reduced:true});await settle();assert.equal(f.attempts,0);assert.equal(f.button.hidden,false);
    f.button.emit('click');await settle();assert.equal(f.attempts,1);assert.equal(f.video.paused,false);
});
test('recupera un bloqueo sin progreso y evita recargas infinitas', async()=>{
    const f=fixture();await settle();f.tick();await settle();f.tick();await settle();f.tick();await settle();
    assert.equal(f.loads,1);assert.equal(f.button.hidden,false);const attempts=f.attempts;
    f.tick();await settle();assert.equal(f.attempts,attempts);assert.equal(f.loads,1);
});
test('un avance real y la vuelta a la pestaña recuperan el estado', async()=>{
    const f=fixture();await settle();f.document.hidden=true;f.document.emit('visibilitychange');assert.equal(f.video.paused,true);
    f.document.hidden=false;f.document.emit('visibilitychange');await settle();assert.equal(f.video.paused,false);
    f.video.currentTime=2;f.video.emit('timeupdate');assert.equal(f.button.hidden,true);
});
