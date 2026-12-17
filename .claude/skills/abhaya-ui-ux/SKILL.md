---
name: abhaya-ui-ux
description: Use when designing or changing any screen of the Abaya Dhana Yathra website or its admin CMS, so the look, wording and accessibility stay consistent.
---

# Abaya Dhana Yathra UI/UX

Read `AGENTS.md` first. This file is the detail behind its UI/UX rules.

## Goal of the public site
Make a visitor feel the work is real and that one small act matters, then make contacting the admin effortless. There is no payment step. The main action is **"Help us help"** which leads to the contact buttons.

## Look
- Arch frames for photos, a dashed journey line for plans. Do not add other signature shapes.
- Colours come from the logo. Gold (`bg-gold`, navy or ink text on it) is only for the main action on a screen. Sky for links and focus rings. Heart red only on testimonial quote marks and errors.
- Big, calm type; line length under 70 characters; Sinhala and Tamil get more line height.
- Generous space. Sections alternate paper and mist; one dark navy band for the closing call. The header has a thin gold line under it.

## Words
- Plain verbs, sentence case, active voice. A button says what happens: "Send message", "Publish", "Save changes".
- The same action keeps the same name everywhere ("Publish" then "Published").
- Errors say what went wrong and how to fix it. They never apologise vaguely.
- Empty screens invite an action and never look broken.

## Interaction
- Mobile first (check 360px wide). Tap targets at least 44px.
- Visible keyboard focus. Every control reachable by keyboard. Dialogs trap focus and close with Esc.
- Respect `prefers-reduced-motion`.
- Loading, empty and error states exist for every data screen.
- Forms: label above field, errors under the field with `role="alert"`, never rely on colour alone.

## Admin screens
- One job per screen. A list shows status badges (Draft, Published, Archived) and a clear primary button.
- Tabs for the three languages. English is required, Sinhala and Tamil optional with a hint that English will show if empty.
- Saving shows a calm confirmation. Destructive actions (delete, unpublish, reject) ask first and say what will happen.
- Show how a published item looks to visitors with a "View on site" link.
- Large touch-friendly controls: the admin may use a phone.

## Checklist before finishing a screen
- [ ] Works at 360px and 1280px
- [ ] Keyboard only
- [ ] Sinhala and Tamil text fits without breaking layout
- [ ] Empty, loading and error states
- [ ] No invented content, no payment wording
