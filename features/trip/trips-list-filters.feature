Feature: Trips list uses the world canvas + Field Journal card
  As a trKip Planner user
  I want the root screen to be a world map with a floating Field Journal
  So that my trips feel spatial, not listed in a dashboard

  Background:
    Given the dev server is running
    And trips exist in the local database

  Scenario: Root renders the split trips list
    When the user visits "/"
    Then a world-map canvas is rendered behind the tab bar
    And a "FieldJournalCard" is rendered with filter chips and a trip list
    And a "TravelYearWaveform" strip is rendered above the tab bar
    And the "Cards" and "List" toggle is not present anywhere

  Scenario: Continent and tag filters AND-compose
    Given the trips include a "#road-trip" trip in Europe and one in Asia
    When the user selects the "Europe" continent chip and the "#road-trip" tag
    Then the list shows only the European road trip

  Scenario: Pin tap scrolls the row into view
    Given three trip pins are visible on the world canvas
    When the user taps the "Japan" pin
    Then the "Japan" row is highlighted and scrolled into view inside the card

  Scenario: Field Journal card drag position persists
    When the user drags the Field Journal card 200 pixels to the right
    And the user reloads the page
    Then the card appears at the dragged position
