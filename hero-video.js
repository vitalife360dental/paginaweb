/* Inicio silencioso, recuperación acotada y alternativa accesible para la portada. */
function initializeHeroVideo(video, section, button, reducedMotion) {
    if (!video) return () => {};
    let optedIn = false;
    let pending = false;
    let attempt = 0;
    let lastTime = video.currentTime;
    let lastProgress = Date.now();
    let recoveries = 0;
    let blocked = false;
    let timer;
    const visible = () => {
        if (document.hidden) return false;
        const rect = section?.getBoundingClientRect();
        return !rect || (rect.bottom > 0 && rect.top < window.innerHeight);
    };
    const showButton = () => { if (button) button.hidden = !visible(); };
    const hideButton = () => { if (button) button.hidden = true; };
    function start(explicit = false) {
        if (!visible()) { hideButton(); return; }
        if (explicit) { optedIn = true; blocked = false; }
        if (reducedMotion && !optedIn) { showButton(); return; }
        if ((blocked || pending) && !explicit) return;
        if (explicit && (video.error || (!video.paused && Date.now() - lastProgress > 6000))) {
            video.load();
            pending = false;
            lastProgress = Date.now();
        }
        if (!video.paused) return;
        video.muted = true;
        video.defaultMuted = true;
        video.playsInline = true;
        video.loop = true;
        video.controls = false;
        pending = true;
        const currentAttempt = ++attempt;
        const failed = error => {
            if (currentAttempt !== attempt) return;
            pending = false;
            if (error?.name === 'AbortError') return;
            blocked = true;
            showButton();
        };
        try {
            Promise.resolve(video.play()).then(() => {
                if (currentAttempt !== attempt) return;
                pending = false;
                blocked = false;
                hideButton();
            }, failed);
        } catch (error) { failed(error); }
    }
    video.muted = true;
    video.defaultMuted = true;
    video.playsInline = true;
    video.loop = true;
    video.setAttribute('webkit-playsinline', '');
    if (reducedMotion) { video.autoplay = false; video.pause(); }
    function progressed() {
        if (Math.abs(video.currentTime - lastTime) > 0.01) {
            lastTime = video.currentTime;
            lastProgress = Date.now();
            recoveries = 0;
            blocked = false;
            hideButton();
        }
    }
    video.addEventListener('timeupdate', progressed);
    video.addEventListener('playing', () => { lastProgress = Date.now(); hideButton(); });
    video.addEventListener('loadeddata', () => start());
    video.addEventListener('canplay', () => start());
    video.addEventListener('error', () => { pending = false; blocked = true; showButton(); });
    video.addEventListener('ended', () => { video.currentTime = 0; start(); });
    button?.addEventListener('click', () => start(true));
    for (const name of ['touchend', 'pointerup', 'keydown']) {
        document.addEventListener(name, event => {
            if (event.target?.closest?.('.hero-video-play')) return;
            if (!reducedMotion || optedIn) start(true);
        }, { passive: true, capture: true });
    }
    function check() {
        if (!visible()) { lastProgress = Date.now(); hideButton(); return; }
        if (reducedMotion && !optedIn) { showButton(); return; }
        if (blocked) { showButton(); return; }
        progressed();
        if (video.paused && !pending) start();
        if (Date.now() - lastProgress < 8000) return;
        // No dejar una promesa de play pendiente indefinidamente ni recargar en bucle.
        if (recoveries < 2) {
            ++recoveries; ++attempt; pending = false;
            if (recoveries === 1 && video.readyState >= 2) video.pause();
            else video.load();
            lastProgress = Date.now();
            start();
        } else { blocked = true; showButton(); }
    }
    window.addEventListener('pageshow', () => {
        lastProgress = Date.now(); start();
        if (!timer) timer = window.setInterval(check, 2000);
    });
    window.addEventListener('pagehide', () => { window.clearInterval(timer); timer = null; });
    document.addEventListener('visibilitychange', () => {
        if (document.hidden) { video.pause(); hideButton(); }
        else { lastProgress = Date.now(); start(); }
    });
    window.addEventListener('online', () => { blocked = false; start(); });
    timer = window.setInterval(check, 2000);
    start();
    return () => start();
}
