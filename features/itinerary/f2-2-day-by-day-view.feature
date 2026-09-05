@legacy
# Superseded by the Epic 10 map-first Plan sheet. Kept as historical product intent.
Feature: Day-by-Day View
  As a trip planner
  I want a day-by-day itinerary view
  So that I can see all my planned activities for every day of a trip

  Background:
    Given the app is loaded
    And the database contains a trip "Japan Spring 2026" with slug "japan-2026"
    And that trip has 3 days with items

  Rule: Trip list displays all saved trips

    Scenario: User sees list of trips on launch
      Given I am on the Trips tab
      Then I should see a list of trip cards
      And each card shows the trip name, date range, and status badge

    Scenario: User taps a trip to open the day-by-day view
      Given I am on the Trips tab
      When I tap the "Japan Spring 2026" trip card
      Then I should be navigated to "/trips/japan-2026"
      And the day-by-day view should load

  Rule: Day-by-day view shows all days for a trip

    Scenario: All days render as collapsed cards with day number and mini bar
      Given I have navigated to "/trips/japan-2026"
      And the trip has finished loading
      Then I should see 3 collapsed day cards
      And each card shows a day number, title, date, item count, and mini timeline bar

    Scenario: Tap a collapsed day expands it to show the item timeline
      Given I am viewing the day-by-day view for "japan-2026"
      When I tap the collapsed card for "Day 1"
      Then "Day 1" should expand to show its item list
      And all other day cards should remain collapsed

    Scenario: Tap an expanded day collapses it back
      Given "Day 1" is expanded
      When I tap the header of "Day 1"
      Then "Day 1" should collapse back to the summary card

  Rule: Expanded day shows items in time order

    Scenario: Timed items display with time, type dot, name, and duration pill
      Given "Day 1" is expanded
      And "Day 1" has an item "Flight NH201" of type "transport" at 09:00 with duration 150 minutes
      Then I should see a row showing "09:00", a purple dot, "Flight NH201", and "2h 30m"

    Scenario: Timeless items display with dash and dimmed style
      Given "Day 1" is expanded
      And "Day 1" has an item "Explore Shinjuku" with no time_start
      Then I should see a row showing "—", a neutral dot, and "Explore Shinjuku" at reduced opacity

    Scenario: Empty day shows a placeholder message
      Given the trip has a day with no items
      When I expand that day card
      Then I should see an empty-state message such as "No items planned for this day"

  Rule: Trip list card style is configurable

    Scenario: Default card style is compact rows
      Given I have not changed any preferences
      When I view the Trips tab
      Then trip cards should be displayed in compact row style

    Scenario: User toggles to cover cards in settings
      Given I am on the Settings tab
      When I toggle the trip card style to "Cover"
      Then the Trips tab should display trip cards with a gradient cover header

  Rule: Loading and error states

    Scenario: Loading spinner shown while trip data loads
      Given I navigate to "/trips/japan-2026"
      When the trip data has not yet loaded
      Then I should see a loading indicator

    Scenario: Error message shown when trip is not found
      Given I navigate to "/trips/nonexistent-trip"
      When the load completes
      Then I should see an error message indicating the trip was not found
