(() => {
  "use strict";

  const endpoint = "https://script.google.com/macros/s/AKfycbztgWe1iPPPooa5PSJQn09jdmrsrkhnb9cR1yELO3FoIdyMxsqyamTceugQFzEmbVUFAA/exec";
  async function request(payload) {
    const response = await fetch(endpoint, { method: "POST", credentials: "omit",
      body: JSON.stringify(payload) });
    if (!response.ok) throw Error("Please try again or contact Nayomi or Manuk.");
    const result = await response.json();
    if (!result.ok) throw Error(result.error || "Please try again.");
    return result;
  }
  let activePin = "";
  const $ = (id) => document.getElementById(id);
  const gate = $("invite-gate");
  const pinForm = $("invite-pin-form");
  const pinInput = $("invite-pin");
  const pinError = $("pin-error");
  const pinEntry = $("pin-entry");
  const pinWelcome = $("pin-welcome");
  const greeting = $("guest-greeting");
  const guestPeople = $("guest-people");
  const enter = $("enter-wedding");
  const ribbon = $("personal-invitation");
  const invitationTitle = $("personal-invite-title-names");
  const invitationMembers = $("personal-invite-members");
  const switchButton = $("switch-invitation");
  const rsvpNote = $("invitation-rsvp-note");
  const choicesBox = $("invited-people-choices");
  const attendeesBox = $("invite-attendees");
  const plusFields = $("plus-one-fields");
  const rsvpForm = $("wedding-rsvp");
  const previewButton = $("rsvp-submit");
  const previewResult = $("rsvp-preview-result");
  const guestName = $("guest-name");
  const guestList = $("guest-list");
  const extraGuest = $("partner-name");
  const childrenCount = $("children-count");
  const childrenRows = $("children-rows");

  if (!gate || !pinForm || !rsvpForm || !choicesBox) return;

  // Keep HTML input rules in sync even when a browser restores an older form.
  pinInput.maxLength = 7;
  pinInput.minLength = 7;
  pinInput.pattern = "[0-9]{7}";

  const monogram = $("wedding-transition");
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)");

  function showMonogram() {
    if (!monogram || reduceMotion.matches || !monogram.animate) return;
    for (const animation of monogram.getAnimations()) animation.cancel();
    monogram.animate([
      { opacity: 0 },
      { opacity: 1, offset: 0.15 },
      { opacity: 1, offset: 0.72 },
      { opacity: 0 }
    ], { duration: 1900, easing: "ease-in-out" });
  }

  document.addEventListener("click", event => {
    const link = event.target.closest?.('a[href^="#"]');
    if (!link || link.classList.contains("skip-link") || event.button !== 0 ||
        event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    if (document.getElementById(link.hash.slice(1))) showMonogram();
  });

  let activeInvitation = null;
  const isPlusOne = (name) => /\bplus[\s-]+one$/i.test(String(name).trim());
  const joinPeople = (names) => new Intl.ListFormat("en-AU", {style:"long", type:"conjunction"}).format(names);
  function partyCopy(invitation) {
    const slots = invitation.adults.filter(isPlusOne).length;
    const named = [...invitation.adults.filter(name => !isPlusOne(name)),
      ...invitation.children.map(child => child.name)];
    if (!slots) return { title: invitation.title, label: invitation.label,
      people: [...invitation.adults, ...invitation.children.map(child => child.name)].join(", ") };
    const guests = slots === 1 ? "one guest" : slots + " guests";
    const firstNames = named.map(name => String(name).trim().split(/\s+/)[0]);
    const title = [...firstNames, slots === 1 ? "Guest" : slots + " Guests"].join(" & ");
    return { title, label: joinPeople([...named, guests]), people: joinPeople([...named, guests]) };
  }

  const plusInputs = () => [...plusFields.querySelectorAll("input[data-plus-index]")];
  const slotLabel = (field) => plusInputs().length === 1
    ? "Plus-one name" : "Plus-one " + field.dataset.plusNumber + " name";

  // The RSVP service validates roster names against the PIN. Keep those IDs
  // intact and save supplied guest names with the existing private RSVP note.
  function readPlusNames(message) {
    const lines = String(message || "").split("\n");
    const names = new Map();
    while (/^Plus-one(?: \d+)? name: /.test(lines[0] || "")) {
      const [, number, name] = lines.shift().match(/^Plus-one(?: (\d+))? name: (.*)$/);
      names.set(number || "1", name);
    }
    if (names.size && lines[0] === "") lines.shift();
    return { names, message: lines.join("\n") };
  }

  function receiptNames(reply) {
    const supplied = readPlusNames(reply.message).names;
    return reply.names.map(name => {
      if (!isPlusOne(name)) return name;
      const index = activeInvitation.adults.indexOf(name);
      const number = activeInvitation.adults.slice(0, index + 1).filter(isPlusOne).length;
      return supplied.get(String(number)) || "Your guest";
    });
  }

  const setSiteInert = (isLocked) => {
    for (const node of document.querySelectorAll("body > .topbar, body > main, body > .site-footer")) {
      node.inert = isLocked;
    }
  };
  setSiteInert(true);

  function openPinScreen() {
    showMonogram();
    document.body.classList.add("invitation-preview-locked");
    setSiteInert(true);
    gate.hidden = false;
    pinWelcome.hidden = true;
    pinEntry.hidden = false;
    pinForm.reset();
    pinError.textContent = "";
    activeInvitation = null;
    activePin = "";
    showReceipt(null);
    rsvpForm.reset();
    ribbon.hidden = true;
    rsvpNote.hidden = true;
    attendeesBox.hidden = true;
    choicesBox.replaceChildren();
    plusFields.replaceChildren();
    plusFields.hidden = true;
    previewButton.disabled = true;
    previewResult.hidden = true;
    previewResult.replaceChildren();
    guestName.value = "";
    guestList.value = "";
    extraGuest.value = "";
    childrenCount.value = "0";
    childrenCount.dispatchEvent(new Event("change", { bubbles: true }));
    for (const choice of rsvpForm.querySelectorAll('input[name="attending"]')) {
      choice.checked = false;
      choice.dispatchEvent(new Event("change", { bubbles: true }));
    }
    requestAnimationFrame(() => pinInput.focus());
  }

  async function readPin(raw) {
    const pin = String(raw || "").replace(/\D/g, "").slice(0, 7);
    pinInput.value = pin;
    const button = pinForm.querySelector("button[type=submit]");
    if (button.disabled) return;
    button.disabled = true;
    pinInput.readOnly = true;
    pinError.textContent = "Opening your invitation…";
    let invitation;
    try {
      invitation = (await request({action:"lookup", pin})).invitation;
      activePin = pin;
    } catch (error) {
      pinError.textContent = error.message;
      pinInput.setAttribute("aria-invalid", "true");
      return;
    } finally {
      button.disabled = false;
      pinInput.readOnly = false;
    }
    pinInput.removeAttribute("aria-invalid");
    pinError.textContent = "";
    activeInvitation = invitation;

    // Build the welcome entirely with textContent: no HTML generated from names.
    const party = partyCopy(invitation);
    $("guest-greeting-names").textContent = party.title;
    guestPeople.textContent = "Your invitation is for " + party.people + ".";
    showMonogram();
    pinEntry.hidden = true;
    pinWelcome.hidden = false;
    greeting.focus();
  }

  pinForm.addEventListener("submit", (event) => {
    event.preventDefault();
    readPin(pinInput.value);
  });

  pinInput.addEventListener("input", () => {
    pinInput.value = pinInput.value.replace(/\D/g, "").slice(0, 7);
    pinError.textContent = "";
    pinInput.removeAttribute("aria-invalid");
  });



  function buildChoice(personName, type, index) {
    const label = document.createElement("label");
    label.className = "invited-choice";
    const checkbox = document.createElement("input");
    checkbox.type = "checkbox";
    const plusOne = type === "adult" && isPlusOne(personName);
    checkbox.checked = !plusOne;
    checkbox.dataset.type = type;
    checkbox.dataset.index = String(index);
    checkbox.addEventListener("change", syncAttendees);

    const text = document.createElement("span");
    const name = document.createElement("strong");
    name.textContent = plusOne ? "Your guest (plus-one)" : personName;
    const note = document.createElement("small");
    note.textContent = type === "child" ? "Child" : "Adult";
    text.append(name, note);
    label.append(checkbox, text);
    return label;
  }

  function buildPlusField(index, number, total, value) {
    const field = document.createElement("div");
    field.className = "field";
    field.hidden = true;
    const label = document.createElement("label");
    const input = document.createElement("input");
    const required = document.createElement("span");
    input.id = "plus-one-name-" + number;
    input.type = "text";
    input.maxLength = 120;
    input.placeholder = "First and last name";
    input.autocomplete = "off";
    input.dataset.plusIndex = String(index);
    input.dataset.plusNumber = String(number);
    input.value = value || "";
    input.disabled = true;
    input.addEventListener("input", () => input.setCustomValidity(""));
    label.htmlFor = input.id;
    label.textContent = total === 1 ? "Your guest’s full name " : "Guest " + number + "’s full name ";
    required.className = "required";
    required.textContent = "*";
    required.setAttribute("aria-hidden", "true");
    label.append(required);
    field.append(label, input);
    return field;
  }

  function getSelectedMembers() {
    if (!activeInvitation) return { adults: [], children: [] };
    const checked = [...choicesBox.querySelectorAll('input[type="checkbox"]:checked')];
    const adults = checked.filter(x => x.dataset.type === "adult")
      .map(x => activeInvitation.adults[Number(x.dataset.index)]).filter(Boolean);
    const children = checked.filter(x => x.dataset.type === "child")
      .map(x => activeInvitation.children[Number(x.dataset.index)]).filter(Boolean);
    return { adults, children };
  }

  function syncAttendees() {
    if (!activeInvitation) return;
    const attending = rsvpForm.querySelector('input[name="attending"]:checked')?.value;
    const selected = getSelectedMembers();

    // Parent/child names are always drawn from the invited sample group.
    guestList.value = selected.adults.join("\n");
    extraGuest.value = selected.adults.find(x => x !== activeInvitation.adults[0]) || "";
    childrenCount.value = String(selected.children.length);
    childrenCount.dispatchEvent(new Event("change", { bubbles: true }));

    const childNameInputs = [...childrenRows.querySelectorAll('input[name$="_name"]')];
    const childAgeInputs = [...childrenRows.querySelectorAll('input[name$="_age"]')];
    selected.children.forEach((child, i) => {
      if (childNameInputs[i]) {
        childNameInputs[i].value = child.name;
        childNameInputs[i].readOnly = true;
      }
      if (childAgeInputs[i]) {
        // Sample ages are illustrative and can be edited to try the form.
        childAgeInputs[i].value = activeInvitation.reply?.childAges?.[child.name] ?? child.age ?? "";
      }
    });
    attendeesBox.hidden = attending !== "yes";
    let visible = false;
    for (const input of plusInputs()) {
      const choice = choicesBox.querySelector('input[data-type="adult"][data-index="' + input.dataset.plusIndex + '"]');
      const show = attending === "yes" && !!choice?.checked;
      input.closest(".field").hidden = !show;
      input.disabled = !show;
      input.required = show;
      if (!show) input.setCustomValidity("");
      visible ||= show;
    }
    plusFields.hidden = !visible;
    previewResult.hidden = true;
  }

  function showReceipt(reply) {
    const status = $("saved-rsvp-status");
    status.hidden = !reply;
    status.textContent = reply
      ? "You’ve already RSVPed. " + (reply.attending === "yes" ? "Attending: " + receiptNames(reply).join(", ") + ". " : "You’ve let us know you can’t attend. ") + "To make a change, update the form above and submit it again."
      : "";
    previewButton.textContent = reply ? "Update RSVP by 24 Jan" : "RSVP by 24 Jan";
  }

  function setupInvitation() {
    if (!activeInvitation) return;
    rsvpForm.reset();
    childrenRows.replaceChildren();
    previewResult.replaceChildren();
    $("form-feedback").textContent = "";
    const party = partyCopy(activeInvitation);
    const reply = activeInvitation.reply;
    const savedNote = readPlusNames(reply?.message);
    invitationTitle.textContent = party.title;
    invitationMembers.textContent = "Included on your invitation: " + party.people;
    rsvpNote.textContent = "RSVP for " + party.label + ".";
    choicesBox.replaceChildren();
    plusFields.replaceChildren();
    const slotCount = activeInvitation.adults.filter(isPlusOne).length;
    let slotNumber = 0;
    activeInvitation.adults.forEach((name, i) => {
      choicesBox.append(buildChoice(name, "adult", i));
      if (isPlusOne(name)) {
        slotNumber++;
        plusFields.append(buildPlusField(i, slotNumber, slotCount, savedNote.names.get(String(slotNumber))));
      }
    });
    activeInvitation.children.forEach((child, i) => choicesBox.append(buildChoice(child.name, "child", i)));

    guestName.value = activeInvitation.adults[0] || "";
    guestName.readOnly = true;
    guestList.readOnly = true;
    extraGuest.readOnly = true;

    // Keep the existing spreadsheet-ready hidden fields, but use invitee
    // selection rather than free-text names for this personalised demo.
    for (const id of ["guest-list", "partner-name", "children-count"]) {
      const field = $(id)?.closest(".field");
      if (field) field.hidden = true;
    }

    for (const item of rsvpForm.querySelectorAll('input[name="attending"]')) {
      item.checked = false;
    }
    rsvpForm.querySelector('input[name="attending"]')
      ?.dispatchEvent(new Event("change", { bubbles: true }));
    syncAttendees();
    if (reply) {
      for (const choice of choicesBox.querySelectorAll("input")) {
        const person = choice.dataset.type === "adult" ? activeInvitation.adults[choice.dataset.index] : activeInvitation.children[choice.dataset.index].name;
        choice.checked = reply.attending === "yes" ? reply.names.includes(person) : !isPlusOne(person);
      }
      const radio = [...rsvpForm.elements.attending].find(input => input.value === reply.attending);
      if (radio) {
        radio.checked = true;
        radio.dispatchEvent(new Event("change", { bubbles: true }));
      }
      for (const key of ["dietary_requirements", "allergies", "accessibility_requirements", "song_request", "message"]) {
        if (rsvpForm.elements[key]) rsvpForm.elements[key].value = key === "message" ? savedNote.message : reply[key] || "";
      }
    }
    showReceipt(reply);
    ribbon.hidden = false;
    rsvpNote.hidden = false;
    previewButton.disabled = false;
    previewResult.hidden = true;
  }

  enter.addEventListener("click", () => {
    if (!activeInvitation) return;
    showMonogram();
    setupInvitation();
    gate.hidden = true;
    document.body.classList.remove("invitation-preview-locked");
    setSiteInert(false);
    window.scrollTo({ top: 0, behavior: "instant" });
    $("personal-invitation")?.querySelector("h2")?.focus?.();
  });

  switchButton?.addEventListener("click", openPinScreen);

  rsvpForm.querySelectorAll('input[name="attending"]').forEach((radio) => {
    radio.addEventListener("change", () => {
      if (!activeInvitation) return;
      syncAttendees();
    });
  });

  function showSavedReply(attending) {
    const accepted = attending === "yes";
    previewResult.hidden = false;
    previewResult.textContent = accepted
      ? "Thank you for RSVPing! We can’t wait to party with you on 7 March!"
      : "We’re sorry you can’t make it. Thank you for letting us know. We’ll miss you on the day.";

    const dialog = $("saved-reply");
    $("saved-reply-title").textContent = accepted ? "Thank you for RSVPing!" : "We’re sorry you can’t make it.";
    $("saved-reply-message").textContent = accepted ? "We can’t wait to party with you on 7 March!" : "Thank you for letting us know. We’ll miss you on the day.";
    dialog.querySelector(".reply-sparkles")?.remove();
    dialog.classList.toggle("reply-accepted", accepted);

    if (accepted) {
      const sparkles = document.createElement("span");
      sparkles.className = "reply-sparkles";
      sparkles.setAttribute("aria-hidden", "true");
      for (let i = 0; i < 60; i++) {
        const star = document.createElement("span");
        star.className = "reply-star";
        star.style.left = (((i % 10) + Math.random()) * 10) + "%";
        star.style.top = ((Math.floor(i / 10) + Math.random()) * 100 / 6) + "%";
        star.style.setProperty("--size", (12 + Math.random() * 26) + "px");
        star.style.setProperty("--entry-x", (i % 2 ? 1 : -1) * (35 + Math.random() * 60) + "vw");
        star.style.setProperty("--entry-y", (Math.random() - 0.5) * 70 + "vh");
        star.style.setProperty("--delay", Math.round(Math.random() * 320) + "ms");
        star.style.setProperty("--phase", -Math.round(Math.random() * 3500) + "ms");
        sparkles.append(star);
      }
      dialog.append(sparkles);
    }
    dialog.showModal();
  }

  rsvpForm.addEventListener("submit", async event => {
    event.preventDefault();
    if (!activePin || previewButton.disabled) return;
    const data = new FormData(rsvpForm);
    const attending = data.get("attending");
    const selected = getSelectedMembers();
    const names = attending === "yes" ? [...selected.adults, ...selected.children.map(c => c.name)] : [];
    previewResult.hidden = false;
    if (attending === "yes" && !names.length) {
      previewResult.textContent = "Select the guests attending.";
      return;
    }
    guestList.required = false;
    const namedGuests = attending === "yes" ? plusInputs().filter(input => !input.disabled) : [];
    for (const input of namedGuests) {
      input.setCustomValidity(input.value.trim() ? "" : "Enter your guest’s full name, or untick that guest.");
    }
    if (!rsvpForm.reportValidity()) { previewResult.hidden = true; return; }
    const childAges = {};
    if (attending === "yes") selected.children.forEach((child,i) => {
      const age = data.get("child_" + (i+1) + "_age");
      if (age) childAges[child.name] = age;
    });
    const payload = {action:"rsvp", pin:activePin, attending, names, childAges};
    for (const key of ["dietary_requirements","allergies","accessibility_requirements","song_request","message"])
      payload[key] = data.get(key) || "";
    if (namedGuests.length) {
      const lines = namedGuests.map(input => slotLabel(input) + ": " + input.value.trim());
      payload.message = lines.join("\n") + (payload.message ? "\n\n" + payload.message : "");
    }
    previewButton.disabled = true;
    switchButton.disabled = true;
    previewResult.textContent = "Sending your RSVP…";
    try {
      const result = await request(payload);
      if (!result.saved) throw Error("Your RSVP could not be confirmed.");
      activeInvitation.reply = payload;
      showReceipt(payload);
      showSavedReply(attending);
    } catch (error) {
      previewResult.textContent = error.message + " Your RSVP has not been confirmed.";
    } finally {
      previewButton.disabled = false;
      switchButton.disabled = false;
    }
  });
})();

