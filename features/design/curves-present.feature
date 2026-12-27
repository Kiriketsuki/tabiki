Feature: Hand-drawn curve surfaces render on trip screens
  As a Tabiki user
  I want the app's signature curves to appear where the design calls for them
  So that the interface reads as a field journal, not a dashboard

  Background:
    Given the dev server is running
    And a trip "japan-2026" exists in the local database

  Scenario: The trip detail shows the days as a plain index
    When the user visits "/trips/japan-2026"
    Then each day has one row with its number, date and stops
    And the map stands in a frame with its scale and credits below

  Scenario: Ambient contour marks appear on the trips screen
    When the user visits "/"
    Then ambient contour-line SVGs render in empty corners of the Trips screen
