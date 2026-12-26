// القائمة الجانبية: تتسحب بالماوس، تتطوى لشريط أيقونات، وتفضل زي ما هي بعد
// إعادة التحميل. المقاس بيتحفظ في المتصفح نفسه، ومفيش أي حاجة بتتبعت للسيرفر.
(function () {
    const MIN = 64;      // شريط الأيقونات
    const MAX = 320;     // أقصى عرض مسموح
    const WIDE = 150;    // من العرض ده وطالع تظهر الأسماء
    const DEFAULT_WIDE = 216;
    const KEY = 'insurecore-side';

    const root = document.documentElement;
    const body = document.body;

    function read() {
        try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch (error) { return {}; }
    }
    function save(state) {
        try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (error) {}
    }

    const stored = read();
    const state = {
        width: Number(stored.width) || MIN,
        lastWide: Number(stored.lastWide) || DEFAULT_WIDE,
    };

    function clamp(width) {
        return Math.max(MIN, Math.min(MAX, Math.round(width)));
    }

    function apply() {
        state.width = clamp(state.width);
        root.style.setProperty('--side-w', state.width + 'px');
        body.classList.toggle('side-wide', state.width >= WIDE);
        body.classList.toggle('side-collapsed', state.width < WIDE);
        const toggle = document.getElementById('side-toggle');
        if (toggle) {
            toggle.setAttribute('aria-expanded', state.width >= WIDE ? 'true' : 'false');
            toggle.title = state.width >= WIDE ? 'طي القائمة' : 'فتح القائمة بالأسماء';
        }
    }

    function isRtl() {
        return (root.getAttribute('dir') || 'rtl') === 'rtl';
    }

    function startDrag(event) {
        const grip = event.currentTarget;
        event.preventDefault();
        const startX = event.clientX;
        const startWidth = state.width;
        grip.setPointerCapture && grip.setPointerCapture(event.pointerId);
        body.classList.add('side-dragging');

        function move(moveEvent) {
            const delta = moveEvent.clientX - startX;
            state.width = startWidth + (isRtl() ? -delta : delta);
            apply();
        }
        function stop() {
            grip.removeEventListener('pointermove', move);
            grip.removeEventListener('pointerup', stop);
            grip.removeEventListener('pointercancel', stop);
            body.classList.remove('side-dragging');
            if (state.width >= WIDE) state.lastWide = state.width;
            save(state);
            apply();
        }
        grip.addEventListener('pointermove', move);
        grip.addEventListener('pointerup', stop);
        grip.addEventListener('pointercancel', stop);
    }

    function onKey(event) {
        const step = event.shiftKey ? 40 : 16;
        const grow = isRtl() ? 'ArrowLeft' : 'ArrowRight';
        const shrink = isRtl() ? 'ArrowRight' : 'ArrowLeft';
        if (event.key === grow) { state.width += step; }
        else if (event.key === shrink) { state.width -= step; }
        else if (event.key === 'Home') { state.width = MIN; }
        else if (event.key === 'End') { state.width = MAX; }
        else { return; }
        event.preventDefault();
        if (state.width >= WIDE) state.lastWide = state.width;
        save(state);
        apply();
    }

    function toggle() {
        if (state.width >= WIDE) {
            state.lastWide = state.width;
            state.width = MIN;
        } else {
            state.width = state.lastWide || DEFAULT_WIDE;
        }
        save(state);
        apply();
    }

    function wire() {
        const grip = document.getElementById('side-grip');
        const button = document.getElementById('side-toggle');
        if (grip) {
            grip.addEventListener('pointerdown', startDrag);
            grip.addEventListener('keydown', onKey);
            grip.setAttribute('tabindex', '0');
        }
        if (button) button.addEventListener('click', toggle);
        apply();
    }

    // The width is set before the first paint so the layout never jumps.
    apply();
    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', wire);
    } else {
        wire();
    }
})();
