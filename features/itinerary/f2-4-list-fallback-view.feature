@legacy
# Retired by F10.1, which removed the Cards/List toggle and fallback panel.
Feature: List Fallback View
  As a trip planner
  I want a full-screen list editor with a persistent map strip
  So that I can reorder my itinerary without losing spatial context

  Background:
    Given the app is loaded
    And the database contains a trip "Japan 2026" with slug "japan-2026"
    And that trip has 5 days with grouped itinerary items

  Rule: Trip detail can switch between cards mode and list mode

    Scenario: User toggles from cards to list
      Given I am viewing "/trips/japan-2026" in cards mode
      When I tap the list-mode toggle
      Then the list fallback view should render
      And the map strip placeholder should be visible

    Scenario: List mode persists across reloads
      Given I have switched the trip detail view to list mode
      When I reload the trip page
      Then the list fallback view should still be active

  Rule: Viewport mode controls which days are emphasized

    Scenario: Highlight mode dims days outside the viewport
      Given the list fallback view is active
      And the viewport window covers Day 2 through Day 3
      Then Day 2 and Day 3 should render at full emphasis
      And days outside the viewport should remain visible but dimmed

    Scenario: Filter mode shows only the in-window days
      Given the list fallback view is active
      And the viewport mode is set to "filter"
      And the viewport window covers Day 2 through Day 3
      Then only Day 2 and Day 3 sections should be rendered

    Scenario: Filter mode shows an empty state when the window has no items
      Given the list fallback view is active
      And the viewport mode is set to "filter"
      And the viewport window covers days with no items
      Then I should see "No items in this window"

  Rule: Items can be reordered and moved across days

    Scenario: Reorder items within a day
      Given Day 3 contains "Fushimi Inari", "Lunch at Nishiki", and "Gion Evening Walk"
      When I drag "Lunch at Nishiki" to the top of Day 3
      Then Day 3 should render "Lunch at Nishiki" before "Fushimi Inari"
      And the reordered order should persist after refresh

    Scenario: Move an item into a different day
      Given Day 2 contains "Tokyo Station", "Lunch at Tsuta", and "Shibuya Crossing"
      And Day 3 contains "Lunch at Nishiki"
      When I drag "Lunch at Nishiki" into Day 2 before "Shibuya Crossing"
      Then Day 2 should render "Lunch at Nishiki" in the dropped position
      And Day 3 should no longer contain "Lunch at Nishiki"

  Rule: The map strip is resizable before the real map ships

    Scenario: User resizes the map strip
      Given the list fallback view is active
      When I drag the map strip handle upward
      Then the map strip should become taller
      And the resized height should persist after refresh

    Scenario: Placeholder copy is shown until Epic 3
      Given the list fallback view is active
      Then I should see "Map coming in Epic 3" inside the map strip
