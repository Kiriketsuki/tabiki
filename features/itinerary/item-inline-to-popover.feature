@legacy
# Superseded by the restored modal CRUD flow in F10.2.
Feature: Item tap expands inline, escalates to popover
  As a trKip Planner user
  I want tapping an item to expand its fields in place
  So that quick edits never take over the whole sheet

  Background:
    Given the dev server is running
    And a trip "portugal-sample" exists in the local database
    And the sheet is at the half detent

  Scenario: Tap expands the row in place
    When the user taps the "Fushimi Inari" item in the day strip
    Then the row expands inline with title, time, duration, category, and notes fields

  Scenario: Expand chevron opens the popover
    Given an item row is inline-expanded
    When the user taps the "expand" chevron on the row
    Then a popover is anchored to the row
    And it shows the item's location, coordinates, attached bookings, and delete / move / schedule actions
