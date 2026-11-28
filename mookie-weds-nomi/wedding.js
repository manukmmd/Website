/* Manuk & Nayomi wedding microsite.
 * No trackers, browser storage or public RSVP records.
 * Enable live responses only after configuring a private, authenticated
 * RSVP collection endpoint with spreadsheet export and spam protection.
 */
(() => {
  'use strict';

  const form = document.getElementById('wedding-rsvp');
  if (!form) return;

  const MAX_CHILDREN = 8;

  const attendingDetails = document.getElementById('attending-details');
  const guestList = document.getElementById('guest-list');
  const childrenCount = document.getElementById('children-count');
  const childrenFields = document.getElementById('children-fields');
  const childrenRows = document.getElementById('children-rows');
  const feedback = document.getElementById('form-feedback');

  const selectedAttendance = () => form.querySelector('input[name="attending"]:checked')?.value || '';

  function updateAttendance() {
    const yes = selectedAttendance() === 'yes';
    attendingDetails.hidden = !yes;
    guestList.required = yes;
    updateChildren();
    feedback.textContent = '';
  }

  function updateChildren() {
    const attending = selectedAttendance() === 'yes';
    const count = attending ? Math.max(0, Math.min(MAX_CHILDREN, Number(childrenCount.value) || 0)) : 0;
    childrenFields.hidden = count === 0;

    const existing = new Map(
      [...childrenRows.querySelectorAll('.child-row')].map((row) => [
        Number(row.dataset.child),
        { name: row.querySelector('input[name$="_name"]')?.value || '', age: row.querySelector('input[name$="_age"]')?.value || '' }
      ])
    );

    childrenRows.replaceChildren();

    for (let i = 1; i <= count; i += 1) {
      const row = document.createElement('div');
      row.className = 'child-row';
      row.dataset.child = String(i);

      const nameField = document.createElement('div');
      nameField.className = 'field';
      const nameLabel = document.createElement('label');
      nameLabel.htmlFor = 'child-name-' + i;
      nameLabel.textContent = 'Child ' + i + ' name';
      const nameInput = document.createElement('input');
      nameInput.type = 'text';
      nameInput.name = 'child_' + i + '_name';
      nameInput.id = 'child-name-' + i;
      nameInput.maxLength = 120;
      nameInput.placeholder = 'Full name';
      nameInput.required = true;
      nameInput.value = existing.get(i)?.name || '';
      nameField.append(nameLabel, nameInput);

      const ageField = document.createElement('div');
      ageField.className = 'field';
      const ageLabel = document.createElement('label');
      ageLabel.htmlFor = 'child-age-' + i;
      ageLabel.textContent = 'Age';
      const ageInput = document.createElement('input');
      ageInput.type = 'number';
      ageInput.name = 'child_' + i + '_age';
      ageInput.id = 'child-age-' + i;
      ageInput.min = '0';
      ageInput.max = '17';
      ageInput.step = '1';
      ageInput.inputMode = 'numeric';
      ageInput.placeholder = 'Years';
      ageInput.required = true;
      ageInput.value = existing.get(i)?.age || '';
      ageField.append(ageLabel, ageInput);

      row.append(nameField, ageField);
      childrenRows.append(row);
    }
  }

  form.querySelectorAll('input[name="attending"]').forEach((input) => {
    input.addEventListener('change', updateAttendance);
  });
  childrenCount.addEventListener('change', updateChildren);

  document.querySelectorAll('[data-open-detail]').forEach((link) => {
    link.addEventListener('click', () => {
      const id = link.getAttribute('data-open-detail');
      const target = document.getElementById(id);
      if (target && target.tagName.toLowerCase() === 'details') target.open = true;
    });
  });

  updateAttendance();
})();
