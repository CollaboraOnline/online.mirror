/* -*- js-indent-level: 8 -*- */
/* global describe it cy require expect before afterEach */

const helper = require('../../common/helper');

describe(['tagdesktop'], 'Presenter console over a hidden document window', { testIsolation: false }, function() {

	let win;
	let restore;
	let frames;
	let endedOn;
	let documentWindows;
	// A slide without effects, so the next click goes to the next slide.
	const startSlide = 3;

	const countFrame = () => { ++frames; };
	const noteEnd = (e) => { endedOn = e.slide; };

	before(function() {
		helper.setupAndLoadDocument('impress/slide_navigation.odp');
		cy.getFrameWindow().then((frameWindow) => {
			win = frameWindow;
			// Without WebGL2 there are no transitions, and a machine without a GPU has a slow one.
			const getContext = win.HTMLCanvasElement.prototype.getContext;
			win.HTMLCanvasElement.prototype.getContext = function(type, attributes) {
				if (type === 'webgl2')
					attributes = Object.assign({}, attributes, { failIfMajorPerformanceCaveat: false });
				return getContext.call(this, type, attributes);
			};
		});
	});

	afterEach(function() {
		cy.then(() => {
			restore();
			win.app.map.off('newslideshowframe', countFrame);
			win.app.map.off('transitionend', noteEnd);
			consoleButton('#exit').click();
		});
		cy.wrap(null).should(() => {
			expect(!!win.app.map.presenterConsole._proxyPresenter, 'console').to.equal(false);
			expect(!!win.app.map.slideShowPresenter._slideShowCanvas, 'slide show').to.equal(false);
		});
		helper.waitForTimers(win, 'slideshowwindowclose');
	});

	function openConsole() {
		frames = 0;
		endedOn = null;
		win.app.map.on('newslideshowframe', countFrame);
		win.app.map.on('transitionend', noteEnd);
		win.app.map.fire('newpresentinconsole', { startSlideNumber: startSlide });

		// A browser gives no animation frames to a hidden window, not even one it was asked for before.
		const iframe = win.app.map.slideShowPresenter._slideShowWindowProxy;
		documentWindows = [win, iframe.contentWindow];
		const originals = documentWindows.map((w) => w.requestAnimationFrame);
		documentWindows.forEach((w, i) => {
			w.requestAnimationFrame = (callback) => originals[i].call(w, (time) => {
				if (!w.document.hidden) callback(time);
			});
		});
		restore = () => documentWindows.forEach((w, i) => {
			w.requestAnimationFrame = originals[i];
			delete w.document.hidden;
		});
	}

	// Each document turns hidden and says so by itself, the one of the slide show last.
	function hideDocumentWindow() {
		documentWindows.forEach((w) => {
			Object.defineProperty(w.document, 'hidden', { configurable: true, value: true });
			w.document.dispatchEvent(new w.Event('visibilitychange'));
		});
	}

	function shouldEndOn(slide) {
		cy.wrap(null).should(() => {
			expect(endedOn, 'slide the transition ended on').to.equal(slide);
		});
	}

	function consoleButton(selector) {
		return win.app.map.presenterConsole._proxyPresenter.document.querySelector(selector);
	}

	it('Goes through a slide transition', function() {
		cy.then(openConsole);
		shouldEndOn(startSlide);
		cy.wrap(null).should(() => { expect(frames, 'frames').to.be.greaterThan(0); });

		cy.then(() => {
			hideDocumentWindow();
			frames = 0;
			consoleButton('#next').click();
		});
		shouldEndOn(startSlide + 1);
		cy.wrap(null).should(() => { expect(frames, 'frames').to.be.greaterThan(1); });
	});

	it('Ends a slide transition that runs when the window is hidden', function() {
		let endedOnAtHide;
		cy.then(openConsole);
		shouldEndOn(startSlide);

		cy.then(() => {
			endedOn = null;
			endedOnAtHide = undefined;
			// The timeout lets the frame end, so the next one is already asked for.
			win.app.map.once('transitionstart', () => {
				win.app.map.once('newslideshowframe', () => win.setTimeout(() => {
					endedOnAtHide = endedOn;
					hideDocumentWindow();
				}, 0));
			});
			consoleButton('#next').click();
		});
		shouldEndOn(startSlide + 1);
		cy.then(() => { expect(endedOnAtHide, 'end of the transition before the window was hidden').to.equal(null); });
	});

	it('Draws the first slide when the window is hidden as the console opens', function() {
		cy.then(() => {
			openConsole();
			hideDocumentWindow();
		});
		cy.wrap(null).should(() => { expect(frames, 'frames').to.be.greaterThan(0); });
	});
});
