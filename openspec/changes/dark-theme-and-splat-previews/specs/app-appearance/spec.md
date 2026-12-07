# Spec Delta

## Purpose

Give the app a dark, calm look in the style of a chat app, with blue kept for actions, so that scans and their pictures are the colour on the screen.

## ADDED Requirements

### Requirement: Use a dark neutral look
Screens SHALL use a near-black neutral background with slightly lighter neutral surfaces and off-white text, and SHALL NOT use the navy gradient backdrop.

#### Scenario: Any main screen
- **WHEN** the user opens the menu, the scan list, a review, the viewer or the sign-in screen
- **THEN** the background and cards are dark neutral and text is off-white with enough contrast to read

### Requirement: Keep the glowing primary button
The main action on a screen SHALL be a blue gradient button with a soft blue glow, and other buttons SHALL be quieter outlined neutral buttons.

#### Scenario: A screen with several actions
- **WHEN** a screen offers a main action and other actions
- **THEN** only the main action glows blue

#### Scenario: Disabled
- **WHEN** a button is disabled
- **THEN** it is dimmed and does not glow

### Requirement: Long screens scroll
Any screen whose content can be taller than the display SHALL scroll, so every control on it can be reached.

#### Scenario: Small phone
- **WHEN** a screen's content is taller than the visible area
- **THEN** the user can scroll to every button and line of content

#### Scenario: Pinned action
- **WHEN** a screen has a closing action such as Done
- **THEN** it stays visible below the scrolling content
