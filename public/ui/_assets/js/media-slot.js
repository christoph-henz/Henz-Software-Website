(function () {
    'use strict';

    function initialize(root) {
        if (root.dataset.mediaReady) return;
        root.dataset.mediaReady = '1';
        var slides = Array.from(root.querySelectorAll('[data-media-slide]'));
        var controls = root.querySelector('[data-media-controls]');
        var status = root.querySelector('[data-media-status]');
        var play = root.querySelector('[data-media-play]');
        var previous = root.querySelector('[data-media-prev]');
        var next = root.querySelector('[data-media-next]');
        var reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
        var mode = root.dataset.mode;
        var interval = Number(root.dataset.interval);
        var transition = root.dataset.transition || 'none';
        var mobileViewport = window.matchMedia('(max-width: 600px)');
        if (slides.length < 2 || !controls || !status || !['auto', 'manual', 'both'].includes(mode) || !Number.isInteger(interval) || interval < 2 || interval > 60 || !['none', 'fade', 'slide'].includes(transition)) {
            console.error('Ungültige Slideshow-Konfiguration.', root);
            return;
        }
        var index = 0;
        var playing = mode !== 'manual' && !reducedMotion.matches;
        var hovering = false;
        var focused = false;
        var visible = true;
        var timer = null;
        var controlsHideTimer = null;
        var controlsFocused = false;
        var animations = [];
        var transitionTimer = null;

        function scheduleControlsHide() {
            if (controlsHideTimer !== null) window.clearTimeout(controlsHideTimer);
            controlsHideTimer = null;
            if (mobileViewport.matches && !controlsFocused && root.classList.contains('media-slot-controls-visible')) {
                controlsHideTimer = window.setTimeout(function () {
                    root.classList.remove('media-slot-controls-visible');
                    controlsHideTimer = null;
                }, 10000);
            }
        }
        function revealControls() {
            if (!mobileViewport.matches) return;
            root.classList.add('media-slot-controls-visible');
            scheduleControlsHide();
        }
        function finishTransition() {
            if (transitionTimer !== null) window.clearTimeout(transitionTimer);
            transitionTimer = null;
            animations.forEach(function (animation) { animation.onfinish = null; animation.cancel(); });
            animations = [];
            slides.forEach(function (slide, position) { slide.hidden = position !== index; });
        }

        function schedule() {
            if (timer !== null) window.clearTimeout(timer);
            timer = null;
            if (playing && !hovering && !focused && visible && !document.hidden) {
                timer = window.setTimeout(function () { show(index + 1, false); }, interval * 1000);
            }
        }
        function show(value, manual) {
            finishTransition();
            var oldIndex = index;
            var direction = value < index ? -1 : 1;
            index = (value + slides.length) % slides.length;
            slides.forEach(function (slide, position) {
                slide.hidden = position !== index;
                slide.setAttribute('aria-hidden', position === index ? 'false' : 'true');
                if (position === index) slide.querySelector('img').loading = 'eager';
            });
            if (oldIndex !== index && transition !== 'none' && !reducedMotion.matches && typeof slides[index].animate === 'function') {
                slides[oldIndex].hidden = false;
                var incoming = transition === 'fade'
                    ? [{ opacity: 0 }, { opacity: 1 }]
                    : [{ transform: 'translateX(' + (direction * 100) + '%)' }, { transform: 'translateX(0)' }];
                var outgoing = transition === 'fade'
                    ? [{ opacity: 1 }, { opacity: 0 }]
                    : [{ transform: 'translateX(0)' }, { transform: 'translateX(' + (-direction * 100) + '%)' }];
                var options = { duration: 450, easing: 'ease-in-out', fill: 'both' };
                animations = [slides[oldIndex].animate(outgoing, options), slides[index].animate(incoming, options)];
                animations[1].onfinish = finishTransition;
                transitionTimer = window.setTimeout(finishTransition, options.duration);
            }
            status.textContent = (index + 1) + ' / ' + slides.length;
            status.setAttribute('aria-live', manual ? 'polite' : 'off');
            schedule();
        }
        function updatePlay() {
            if (play) {
                play.textContent = playing ? 'Pause' : 'Start';
                play.setAttribute('aria-label', playing ? 'Diashow pausieren' : 'Diashow starten');
            }
            schedule();
        }
        if (previous) previous.addEventListener('click', function () { show(index - 1, true); });
        if (next) next.addEventListener('click', function () { show(index + 1, true); });
        if (play) play.addEventListener('click', function () { playing = !playing; updatePlay(); });
        controls.addEventListener('click', scheduleControlsHide);
        controls.addEventListener('focusin', function () {
            controlsFocused = true;
            scheduleControlsHide();
        });
        controls.addEventListener('focusout', function (event) {
            controlsFocused = controls.contains(event.relatedTarget);
            scheduleControlsHide();
        });
        root.addEventListener('click', function (event) {
            if (!controls.contains(event.target)) revealControls();
        });
        root.addEventListener('keydown', function (event) {
            if (event.target === root && mobileViewport.matches && ['Enter', ' '].includes(event.key)) {
                event.preventDefault();
                revealControls();
                return;
            }
            if (mode === 'auto' || !['ArrowLeft', 'ArrowRight'].includes(event.key)) return;
            event.preventDefault();
            if (mobileViewport.matches) revealControls();
            show(index + (event.key === 'ArrowRight' ? 1 : -1), true);
        });
        root.addEventListener('mouseenter', function () { hovering = true; schedule(); });
        root.addEventListener('mouseleave', function () { hovering = false; schedule(); });
        root.addEventListener('focusin', function () { focused = true; schedule(); });
        root.addEventListener('focusout', function (event) { focused = root.contains(event.relatedTarget); schedule(); });
        document.addEventListener('visibilitychange', schedule);
        reducedMotion.addEventListener('change', function (event) {
            if (event.matches) { playing = false; finishTransition(); updatePlay(); }
        });
        if ('IntersectionObserver' in window) {
            visible = false;
            new window.IntersectionObserver(function (entries) {
                visible = entries[0].isIntersecting;
                schedule();
            }).observe(root);
        }
        controls.hidden = false;
        show(0, false);
        updatePlay();
    }

    function start() { document.querySelectorAll('[data-media-slideshow]').forEach(initialize); }
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
    else start();
}());
