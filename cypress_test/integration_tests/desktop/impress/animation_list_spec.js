/* global describe it cy beforeEach afterEach require expect Cypress */

var helper = require('../../common/helper');
var desktopHelper = require('../../common/desktop_helper');
var a11yHelper = require('../../common/a11y_helper');

// The list of the Animation deck shows the effects of the slide. Each effect is a row of the tree
// view with two lines: the start icon and the description, then the effect icon and the effect
// name. The start in words is in the row for screen readers only.

function recordSocket(win) {
	Cypress.sinon.spy(win.app.socket, 'sendMessage');
}

function openAnimationDeck(win) {
	cy.then(function () {
		win.app.map.sendUnoCommand('.uno:SidebarDeck.SdCustomAnimationDeck');
	});
	cy.cGet('#SdCustomAnimationDeck').should('be.visible');
	cy.cGet('#custom_animation_list .ui-treeview-entry').should('have.length.greaterThan', 0);
	return cy.then(function () { return helper.processToIdle(win); });
}

function loadAndOpenDeck(context, document, lang, compact) {
	cy.viewport(1600, 900);
	helper.setupAndLoadDocument('impress/' + document, false, false, lang, 'vector=false');
	if (compact)
		desktopHelper.switchUIToCompact();
	else
		desktopHelper.switchUIToNotebookbar();
	cy.getFrameWindow().then(function (win) {
		context.win = win;
		recordSocket(win);
	});
	cy.then(function () {
		return openAnimationDeck(context.win);
	});
}

function row(index) {
	return cy.cGet('#custom_animation_list_' + index);
}

// The cells of a row, in their order: the expander, the description, the start icon, the effect
// icon, the effect name, and the start in words.
function cell(rowElement, index) {
	return rowElement.children[index];
}

function rectangleOf(element) {
	return element.getBoundingClientRect();
}

function rectangleOfText(win, element) {
	var range = win.document.createRange();
	range.selectNodeContents(element);
	return range.getBoundingClientRect();
}

function idle(win) {
	cy.then(function () { return helper.processToIdle(win); });
}

function assertSelectedRows(rows) {
	cy.cGet('#custom_animation_list').should(function (list) {
		var selected = Array.from(list[0].querySelectorAll('.ui-treeview-entry.selected'))
			.map(function (element) { return Number(element.id.substring('custom_animation_list_'.length)); });
		expect(selected, 'the selected rows').to.deep.equal(rows);
	});
}

function assertFocusOnRow(index) {
	cy.getFrameWindow().should(function (win) {
		expect(win.document.activeElement.id, 'the element with the keyboard focus')
			.to.equal('custom_animation_list_' + index);
	});
}

function assertSelectedOption(selector, text) {
	cy.cGet(selector).should(function (select) {
		var option = select[0].options[select[0].selectedIndex];
		expect(option && option.textContent, selector).to.equal(text);
	});
}

// The effect menu starts below the top of the row, at most just below the row, and overlaps the
// row horizontally. It has the keyboard focus.
function assertMenuNextToRow(win, index) {
	cy.cGet('#__MENU__').should(function (menu) {
		var menuRectangle = rectangleOf(menu[0]);
		var rowRectangle = rectangleOf(win.document.getElementById('custom_animation_list_' + index));
		expect(menuRectangle.top, 'top of the menu').to.be.within(rowRectangle.top, rowRectangle.bottom + 4);
		expect(menuRectangle.left, 'left of the menu').to.be.below(rowRectangle.right);
		expect(menuRectangle.right, 'right of the menu').to.be.above(rowRectangle.left);
		expect(menu[0].contains(win.document.activeElement), 'the menu has the keyboard focus').to.equal(true);
	});
}

// The vertical scroll position of the page and of every element around the list.
function scrollPositions(win) {
	var positions = [win.scrollY];
	for (var element = win.document.getElementById('custom_animation_list'); element; element = element.parentElement)
		positions.push(element.scrollTop);
	return positions;
}

// The list is made of text and icons, so the browser never asks the engine to draw a row.
function assertNoRenderedRows(win) {
	var requests = win.app.socket.sendMessage.getCalls()
		.map(function (call) { return String(call.args[0]); })
		.filter(function (message) {
			return message.indexOf('render_entry') >= 0 && message.indexOf('custom_animation_list') >= 0;
		});
	expect(requests, 'requests to draw rows of the animation list').to.have.length(0);
}

describe(['tagdesktop'], 'Animation list', function () {

	beforeEach(function () {
		loadAndOpenDeck(this, 'animation_list.fodp');
	});

	afterEach(function () {
		assertNoRenderedRows(this.win);
	});

	it('each effect shows two lines of text and icons, and is a tree item named by its texts', function () {
		var win = this.win;
		cy.cGet('#custom_animation_list').should('have.attr', 'role', 'tree')
			.and('have.attr', 'aria-label', 'Animation List');
		cy.cGet('#custom_animation_list .ui-treeview-entry').should('have.length', 3);

		var expected = [
			['Rectangle 1: First shape', 'Entrance: Appear', 'On click'],
			['Rectangle 2: Second shape with a long text that does not fit in the sidebar',
				'Emphasis: Spin', 'With previous'],
			['Rectangle 3: Third shape', 'Exit: Disappear', 'After previous'],
		];
		expected.forEach(function (texts, index) {
			row(index).should('have.attr', 'role', 'treeitem');
			row(index).should(function (rowElement) {
				var element = rowElement[0];
				expect(cell(element, 1).textContent, 'the description').to.equal(texts[0]);
				expect(cell(element, 4).textContent, 'the effect name').to.equal(texts[1]);
				expect(cell(element, 5).textContent, 'the start in words').to.equal(texts[2]);
				// The name of a tree item comes from its content, which has all three texts.
				expect(element.textContent, 'the content of the row').to.equal(texts.join(''));
				expect(element.querySelectorAll('[aria-hidden="true"]').length, 'hidden parts').to.equal(0);
			});
		});

		// An effect that starts with the previous one has no start icon. Every icon is loaded.
		row(0).find('img').should('have.length', 2);
		row(1).find('img').should('have.length', 1);
		row(2).find('img').should('have.length', 2);
		cy.cGet('#custom_animation_list img').each(function (image) {
			cy.wrap(image).should(function (icon) {
				expect(icon[0].naturalWidth, 'width of the loaded icon ' + icon[0].src).to.be.greaterThan(0);
				expect(icon[0].getAttribute('alt'), 'text of the icon').to.equal('');
			});
		});

		row(0).should(function (rowElement) {
			var element = rowElement[0];
			var description = rectangleOf(cell(element, 1));
			var startIcon = rectangleOf(cell(element, 2).querySelector('img'));
			var effectIcon = rectangleOf(cell(element, 3).querySelector('img'));
			var effectName = rectangleOf(cell(element, 4));
			var startInWords = rectangleOf(cell(element, 5));
			// The start icon and the description are on the first line, the effect icon and the
			// effect name on the second line, which starts under the description.
			expect(startIcon.right, 'end of the start icon').to.be.at.most(description.left + 1);
			expect(effectIcon.top, 'top of the effect icon').to.be.at.least(description.bottom - 1);
			expect(Math.abs(effectIcon.left - description.left), 'the effect icon is under the description')
				.to.be.below(2);
			expect(effectName.left, 'start of the effect name').to.be.at.least(effectIcon.right);
			expect(Math.abs(effectName.top - effectIcon.top), 'the effect name is on the line of its icon')
				.to.be.below(8);
			// The start in words takes no room in the row.
			expect(startInWords.width * startInWords.height, 'area of the start in words').to.be.at.most(1);
		});

		// A text too long for the list ends with an ellipsis, and the list does not scroll sideways.
		row(1).should(function (rowElement) {
			var text = cell(rowElement[0], 1).querySelector('.ui-treeview-cell-text-content');
			expect(text.scrollWidth, 'width of the whole text').to.be.greaterThan(text.clientWidth);
			expect(win.getComputedStyle(text).textOverflow).to.equal('ellipsis');
		});
		cy.cGet('#custom_animation_list').should(function (list) {
			expect(list[0].scrollWidth, 'width of the content of the list').to.be.at.most(list[0].clientWidth);
		});
	});

	it('a click selects an effect, and the Start and Category boxes follow it', function () {
		row(1).click();
		idle(this.win);
		assertSelectedRows([1]);
		assertSelectedOption('#start_effect_list-input', 'With previous');
		assertSelectedOption('#categorylb-input', 'Emphasis');

		row(2).click();
		idle(this.win);
		assertSelectedRows([2]);
		assertSelectedOption('#start_effect_list-input', 'After previous');
		assertSelectedOption('#categorylb-input', 'Exit');
		cy.cGet('#custom_animation_list [tabindex="0"]').should('have.length', 1);
	});

	it('the arrow keys, Home, and End move the selection and keep the focus on the row', function () {
		var win = this.win;
		var before;

		row(0).click();
		idle(win);
		assertFocusOnRow(0);
		cy.then(function () { before = scrollPositions(win); });

		cy.realPress('ArrowDown');
		idle(win);
		assertSelectedRows([1]);
		assertSelectedOption('#start_effect_list-input', 'With previous');
		assertFocusOnRow(1);
		row(1).should('have.attr', 'tabindex', '0');
		cy.cGet('#custom_animation_list [tabindex="0"]').should('have.length', 1);
		cy.getFrameWindow().should(function () {
			expect(scrollPositions(win), 'scroll positions around the list').to.deep.equal(before);
		});

		cy.realPress('ArrowUp');
		idle(win);
		assertSelectedRows([0]);
		assertFocusOnRow(0);

		cy.realPress('End');
		idle(win);
		assertSelectedRows([2]);
		assertFocusOnRow(2);

		cy.realPress('Home');
		idle(win);
		assertSelectedRows([0]);
		assertFocusOnRow(0);
		cy.getFrameWindow().should(function () {
			expect(scrollPositions(win), 'scroll positions around the list').to.deep.equal(before);
		});
	});

	it('a right click opens the effect menu next to the row, and its choice acts on that row', function () {
		var win = this.win;

		row(2).rightclick();
		cy.cGet('#__MENU__').should('be.visible');
		idle(win);
		assertMenuNextToRow(win, 2);

		cy.cGet('#__MENU__').contains('.ui-treeview-entry', 'Start With Previous').click();
		idle(win);
		cy.cGet('#__MENU__').should('not.exist');
		row(2).should(function (rowElement) {
			expect(cell(rowElement[0], 5).textContent, 'the start in words').to.equal('With previous');
			expect(cell(rowElement[0], 2).querySelector('img'), 'the start icon').to.equal(null);
		});
		assertSelectedOption('#start_effect_list-input', 'With previous');

		row(0).rightclick();
		cy.cGet('#__MENU__').should('be.visible');
		idle(win);
		cy.cGet('#__MENU__').contains('.ui-treeview-entry', 'Remove').click();
		idle(win);
		cy.cGet('#custom_animation_list .ui-treeview-entry').should('have.length', 2);
		row(0).should(function (rowElement) {
			expect(cell(rowElement[0], 1).textContent, 'the first description')
				.to.equal('Rectangle 2: Second shape with a long text that does not fit in the sidebar');
		});
	});

	it('the list shows its label when the last effect is removed, and comes back with a new effect', function () {
		var win = this.win;

		for (var count = 3; count > 0; count--) {
			row(0).click();
			idle(win);
			cy.cGet('#remove_effect button').should('not.be.disabled').click();
			idle(win);
		}
		cy.cGet('#custom_animation_list').should('not.be.visible');
		cy.cGet('#custom_animation_label_parent').should('be.visible');

		cy.then(function () {
			win.app.map.sendUnoCommand('.uno:SelectAll');
		});
		idle(win);
		cy.cGet('#add_effect button').should('not.be.disabled').click();
		idle(win);
		cy.cGet('#custom_animation_label_parent').should('not.be.visible');
		cy.cGet('#custom_animation_list').should('be.visible');
		cy.cGet('#custom_animation_list .ui-treeview-entry').should('have.length.greaterThan', 0);
	});
});

describe(['tagdesktop'], 'Animation list with a group and an interactive sequence', function () {

	beforeEach(function () {
		loadAndOpenDeck(this, 'animation_list_groups.fodp');
	});

	afterEach(function () {
		assertNoRenderedRows(this.win);
	});

	it('an effect on text by paragraph expands and collapses by click and by keys', function () {
		var win = this.win;

		row(0).should('have.attr', 'aria-expanded', 'false');
		row(1).should('not.be.visible');
		row(2).should('not.be.visible');

		row(0).find('.ui-treeview-expander').click();
		idle(win);
		row(0).should('have.attr', 'aria-expanded', 'true');
		row(1).should('be.visible').and('have.attr', 'aria-level', '2');
		row(2).should('be.visible').and('have.attr', 'aria-level', '2');
		// The expander sits at the start of the row, and a row of the group is indented.
		cy.getFrameWindow().should(function () {
			var parentRow = win.document.getElementById('custom_animation_list_0');
			var childRow = win.document.getElementById('custom_animation_list_1');
			var expander = rectangleOf(parentRow.querySelector('.ui-treeview-expander'));
			var parentDescription = rectangleOf(cell(parentRow, 1));
			var childDescription = rectangleOf(cell(childRow, 1));
			expect(expander.right, 'end of the expander').to.be.at.most(parentDescription.left);
			expect(childDescription.left, 'start of the description in the group')
				.to.be.greaterThan(parentDescription.left);
		});

		row(0).find('.ui-treeview-expander').click();
		idle(win);
		row(0).should('have.attr', 'aria-expanded', 'false');
		row(1).should('not.be.visible');

		row(0).click();
		idle(win);
		assertFocusOnRow(0);
		cy.realPress('ArrowRight');
		idle(win);
		row(0).should('have.attr', 'aria-expanded', 'true');
		row(1).should('be.visible');

		// The arrow keys go through the rows of the group that show.
		row(3).click();
		idle(win);
		cy.realPress('ArrowUp');
		idle(win);
		assertFocusOnRow(2);
		assertSelectedRows([2]);

		row(0).click();
		idle(win);
		assertFocusOnRow(0);
		cy.realPress('ArrowLeft');
		idle(win);
		row(0).should('have.attr', 'aria-expanded', 'false');
		row(1).should('not.be.visible');
		assertFocusOnRow(0);
	});

	it('the trigger of an interactive sequence is a one line row with only its description', function () {
		var win = this.win;

		row(3).should('have.attr', 'role', 'treeitem');
		row(3).should(function (rowElement) {
			var element = rowElement[0];
			expect(element.textContent, 'the content of the trigger row').to.equal('Trigger: Rectangle 1');
			expect(element.querySelectorAll('img').length, 'icons of the trigger row').to.equal(0);
			var effectRow = win.document.getElementById('custom_animation_list_4');
			expect(rectangleOf(element).height, 'height of the trigger row')
				.to.be.below(rectangleOf(effectRow).height * 0.75);
			expect(win.getComputedStyle(element).backgroundColor, 'background of the trigger row')
				.to.not.equal(win.getComputedStyle(effectRow).backgroundColor);
		});
		row(4).should(function (rowElement) {
			expect(rowElement[0].textContent).to.equal('Rectangle 2: Target shapeExit: DisappearOn click');
		});

		row(3).click();
		idle(win);
		assertSelectedRows([3]);
	});

	// The check runs before any effect is selected, because a selected effect fills the Effect
	// list, and the search box of that list has no visible label.
	it('the deck with the list and its trigger row passes the accessibility checks', function () {
		row(3).should('be.visible');
		cy.then(function () {
			a11yHelper.runA11yValidation(this.win, 'validatesidebara11y');
		}.bind(this));
	});
});

// The first two effects are on the same shape, so their rows have the same description. The
// description of the third effect has two spaces in a row.
describe(['tagdesktop'], 'Animation list with rows of the same text', function () {

	beforeEach(function () {
		loadAndOpenDeck(this, 'animation_list_same_text.fodp');
	});

	it('a right click opens the effect menu next to the row that was clicked, whatever its text', function () {
		var win = this.win;

		row(1).should(function (rowElement) {
			var firstRow = win.document.getElementById('custom_animation_list_0');
			expect(cell(rowElement[0], 1).textContent, 'the second description')
				.to.equal(cell(firstRow, 1).textContent);
		});

		[1, 2].forEach(function (index) {
			row(index).rightclick();
			cy.cGet('#__MENU__').should('be.visible');
			idle(win);
			assertMenuNextToRow(win, index);
			cy.realPress('Escape');
			idle(win);
			cy.cGet('#__MENU__').should('not.exist');
		});
	});
});

describe(['tagdesktop'], 'Animation list in the classic user interface', function () {

	beforeEach(function () {
		loadAndOpenDeck(this, 'animation_list.fodp', undefined, true);
	});

	it('the list shows each effect on two lines inside the list', function () {
		cy.cGet('#custom_animation_list .ui-treeview-entry').should('have.length', 3);
		cy.cGet('#custom_animation_list').should(function (list) {
			var listRectangle = rectangleOf(list[0]);
			list[0].querySelectorAll('.ui-treeview-entry').forEach(function (rowElement) {
				var rowRectangle = rectangleOf(rowElement);
				var description = rectangleOf(cell(rowElement, 1));
				var effectName = rectangleOf(cell(rowElement, 4));
				expect(effectName.top, 'top of the second line').to.be.at.least(description.bottom - 1);
				expect(rowRectangle.left, 'left of a row').to.be.at.least(listRectangle.left);
				expect(rowRectangle.right, 'right of a row').to.be.at.most(listRectangle.right);
			});
			expect(list[0].scrollWidth, 'width of the content of the list').to.be.at.most(list[0].clientWidth);
		});
		cy.then(function () {
			assertNoRenderedRows(this.win);
		}.bind(this));
	});
});

describe(['tagdesktop'], 'Animation list in a right-to-left user interface', function () {

	beforeEach(function () {
		loadAndOpenDeck(this, 'animation_list_groups.fodp', 'ar');
	});

	it('each row starts on the right, with the expander, the icons, and then the texts', function () {
		var win = this.win;
		cy.then(function () {
			expect(win.document.documentElement.dir, 'direction of the user interface').to.equal('rtl');
		});
		row(0).find('.ui-treeview-expander').click();
		idle(win);
		row(1).should('be.visible');
		cy.getFrameWindow().should(function () {
			var parentRow = win.document.getElementById('custom_animation_list_0');
			var childRow = win.document.getElementById('custom_animation_list_1');
			var expander = rectangleOf(parentRow.querySelector('.ui-treeview-expander'));
			var startIcon = rectangleOf(cell(parentRow, 2).querySelector('img'));
			var effectIcon = rectangleOf(cell(parentRow, 3).querySelector('img'));
			var description = rectangleOf(cell(parentRow, 1));
			var descriptionText = rectangleOfText(win, cell(parentRow, 1).querySelector('.ui-treeview-cell-text-content'));
			expect(expander.left, 'the expander is right of the start icon').to.be.at.least(startIcon.right);
			expect(startIcon.left, 'the start icon is right of the description').to.be.at.least(descriptionText.right - 1);
			expect(Math.abs(effectIcon.right - description.right), 'the effect icon is under the description')
				.to.be.below(2);
			// A row of the group is indented from the right.
			expect(rectangleOf(cell(childRow, 1)).right, 'end of the description in the group')
				.to.be.below(description.right);
		});
		cy.then(function () {
			assertNoRenderedRows(win);
		});
	});
});
