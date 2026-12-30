/* -*- js-indent-level: 8 -*- */
/* global describe it cy require expect before */

const helper = require('../../common/helper');
const desktopHelper = require('../../common/desktop_helper');
const impressHelper = require('../../common/impress_helper');
const a11yHelper = require('../../common/a11y_helper');

describe(['tagdesktop'], 'Slide show controls with the keyboard', { testIsolation: false }, function() {

	let win;

	before(function() {
		helper.setupAndLoadDocument('impress/statusbar.odp', false, false, undefined, 'vector=false');
		desktopHelper.switchUIToNotebookbar();
		cy.getFrameWindow().then((frameWindow) => { win = frameWindow; });
		cy.cGet('.notebookbar #Slideshow-tab-label').click();
	});

	function presenter() {
		return win.app.map.slideShowPresenter;
	}

	function bar() {
		return presenter()._slideNavContainer;
	}

	function shouldFocus(id) {
		cy.wrap(null).should(() => {
			const active = bar().ownerDocument.activeElement;
			expect(bar().contains(active) ? active.id : null, 'focused control').to.equal(id);
		});
	}

	function shouldBeOnSlide(index) {
		impressHelper.waitForSlideShowIdle(win);
		cy.wrap(null).should(() => {
			expect(presenter()._slideShowNavigator.currentSlideIndex, 'slide').to.equal(index);
		});
	}

	function shouldSkipAnimations(skip) {
		cy.wrap(null).should(() => {
			expect(presenter()._navigateSkipTransition, 'animations off').to.equal(skip);
		});
	}

	function shouldShowBar(shown) {
		cy.wrap(null).should(() => {
			const style = bar().ownerDocument.defaultView.getComputedStyle(bar());
			expect(style.visibility, 'controls').to.equal(shown ? 'visible' : 'hidden');
		});
	}

	function useControls() {
		// The bar hides after a few seconds without the mouse.
		cy.then(() => { presenter()._hideSlideControls(); });
		shouldShowBar(false);

		cy.then(() => {
			const ids = Array.from(bar().children).map((control) => control.id);
			expect(ids).to.include.members(['endshow', 'previous', 'next', 'disableanimation']);
			ids.forEach((id) => {
				cy.realPress('Tab');
				shouldFocus(id);
				shouldShowBar(true);
			});
			cy.then(() => {
				presenter()._hideSlideControls();
				// The computed style changes only after the transition.
				expect(bar().style.visibility, 'controls').to.equal('visible');
			});

			cy.realPress('Tab');
			shouldFocus(null);
			cy.realPress(['Shift', 'Tab']);
			shouldFocus(ids[ids.length - 1]);
		});

		shouldFocus('disableanimation');
		cy.realPress('Space');
		shouldSkipAnimations(true);
		cy.realPress('Enter');
		shouldSkipAnimations(false);
		shouldBeOnSlide(0);

		cy.realPress(['Shift', 'Tab']);
		shouldFocus('next');
		cy.realPress('Space');
		shouldBeOnSlide(1);

		cy.realPress(['Shift', 'Tab']);
		shouldFocus('previous');
		cy.realPress('Enter');
		shouldBeOnSlide(0);
	}

	function waitForShowEnd() {
		cy.wrap(null).should(() => {
			expect(!!presenter()._slideShowCanvas, 'slide show').to.equal(false);
			// The full screen exit comes after the canvas is gone, and ends the show that runs then.
			expect(!!win.document.fullscreenElement, 'full screen').to.equal(false);
			expect(!!presenter()._fullscreen, 'full screen show').to.equal(false);
		});
		// The late cleanup of one show would end the next one.
		helper.waitForTimers(win, 'slideshowwindowclose');
		helper.processToIdle(win);
	}

	function endShow() {
		cy.realPress(['Shift', 'Tab']);
		shouldFocus('endshow');
		cy.realPress('Enter');
		waitForShowEnd();
	}

	it('Full screen', function() {
		// Only a trusted click may enter full screen.
		cy.cGet('.notebookbar #slide-presentation-button').realClick();
		shouldBeOnSlide(0);
		cy.wrap(null).should(() => {
			expect(!!win.document.fullscreenElement, 'full screen').to.equal(true);
		});
		useControls();

		a11yHelper.getFocusedAXNode().then((node) => {
			expect(node.role).to.equal('button');
			expect(node.name).to.equal(presenter()._prevButton.getAttribute('aria-label'));
		});
		endShow();
	});

	it('In the window', function() {
		impressHelper.presentInWindow();
		shouldBeOnSlide(0);
		useControls();
		endShow();
	});

	it('Space moves the show on after a mouse click on a control', function() {
		impressHelper.presentInWindow();
		shouldBeOnSlide(0);
		cy.realPress('Tab');
		shouldFocus('endshow');
		impressHelper.clickSlideShowNav(win, '#disableanimation');
		shouldSkipAnimations(true);
		shouldFocus(null);
		cy.realPress('Space');
		shouldBeOnSlide(1);
		shouldSkipAnimations(true);
		cy.realPress('Escape');
		waitForShowEnd();
	});

	it('A dialog over the show keeps the keyboard', function() {
		impressHelper.presentInWindow();
		shouldBeOnSlide(0);
		cy.realPress('Tab');
		shouldFocus('endshow');

		cy.then(() => {
			win.app.map.fire('warn', { url: 'https://example.com/', map: win.app.map, cmd: 'openlink' });
		});
		cy.cGet('#openlink-response-button').should('have.focus');
		cy.then(() => { presenter()._hideSlideControls(); });
		shouldShowBar(false);

		cy.realPress('Tab');
		cy.wrap(null).should(() => {
			const dialog = win.document.getElementById('openlink-response-button').closest('.jsdialog-window');
			expect(dialog.contains(win.document.activeElement), 'focus in the dialog').to.equal(true);
		});
	});
});
