Feature: Find a trip on the map or in the index
  As a traveller
  I want to see my trips in order and find each one on the map
  So that I can open the one I need

  Background:
    Given the dev server is running
    And trips exist in the local database

  Scenario: Root renders the split trips list
    When the user visits "/"
    Then the trips map is framed above the tab bar
    And a "FieldJournalCard" is rendered with filter chips and a trip list
    And the year index leads to a trip without filtering the others
    And the "Cards" and "List" toggle is not present anywhere

  Scenario: Continent and tag filters AND-compose
    Given the trips include a "#road-trip" trip in Europe and one in Asia
    When the user selects the "Europe" continent chip and the "#road-trip" tag
    Then the list shows only the European road trip

  Scenario: Pin tap scrolls the row into view
    Given three trip pins are visible on the world canvas
    When the user taps the "Japan" pin
    Then the "Japan" row is highlighted and scrolled into view in the index

  Scenario: The index stays in its column
    When the user drags the trips heading 200 pixels to the right
    And the user reloads the page
    Then the index stays in the same column

  Scenario: The choice to hide the index persists
    When the user visits "/"
    And the user hides the trip index
    And the user reloads the page
    Then the index stays hidden until the user shows it
