Feature: Trip detail is map-first
  As a trKip Planner user
  I want the trip detail view to be a full-viewport map with a three-detent sheet
  So that planning lives on top of the map, not inside a sidebar

  Background:
    Given the dev server is running
    And a trip "portugal-sample" exists in the local database

  Scenario: Trip detail renders full-viewport map + sheet
    When the user visits "/trips/portugal-sample"
    Then "TripMapSurface" fills the viewport
    And a parchment banner is overlaid at the top-left
    And a "CompassRosette" is overlaid at the top-right
    And the bottom sheet exposes the tabs "Plan", "Bookings", and "Budget"
    And no heading with text "List Editor" is rendered
    And the Cards/List toggle is not rendered

  Scenario: Deprecated bookings route redirects to the sheet
    When the user navigates to "/trips/portugal-sample/bookings"
    Then the URL becomes "/trips/portugal-sample?sheet=bookings"
    And the Bookings tab is the active sheet tab

  Scenario: Deprecated budget route redirects to the sheet
    When the user navigates to "/trips/portugal-sample/budget"
    Then the URL becomes "/trips/portugal-sample?sheet=budget"
    And the Budget tab is the active sheet tab

  Scenario: Deprecated global map route is gone
    When the user navigates to "/map"
    Then the router redirects to "/"
