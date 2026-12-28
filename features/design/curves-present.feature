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

  Scenario: The trips screen has one title and a framed map
    When the user visits "/"
    Then the trips screen has one title and a map frame clear of the index
