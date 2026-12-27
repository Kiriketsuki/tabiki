Feature: Trip detail is map-first
  As a Tabiki user
  I want the trip detail view to be a full-viewport map with a resizable sheet
  So that planning lives on top of the map, not inside a sidebar

  Background:
    Given the dev server is running
    And a trip "japan-2026" exists in the local database

  Scenario: Trip detail renders full-viewport map + sheet
    When the user visits "/trips/japan-2026"
    Then the trip name and its dates stand above the map
    And "TripMapSurface" fills the space below the trip name
    And a "CompassRosette" is kept in the right-side rail above the sheet
    And the bottom sheet exposes the tabs "Plan", "Bookings", and "Budget"
    And no heading with text "List Editor" is rendered
    And the Cards/List toggle is not rendered

  Scenario: Deprecated bookings route redirects to the sheet
    When the user navigates to "/trips/japan-2026/bookings"
    Then the URL becomes "/trips/japan-2026?sheet=bookings"
    And the Bookings tab is the active sheet tab

  Scenario: Deprecated budget route redirects to the sheet
    When the user navigates to "/trips/japan-2026/budget"
    Then the URL becomes "/trips/japan-2026?sheet=budget"
    And the Budget tab is the active sheet tab

  Scenario: Deprecated global map route is gone
    When the user navigates to "/map"
    Then the router redirects to "/"
