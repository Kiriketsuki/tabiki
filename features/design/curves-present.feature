Feature: Hand-drawn curve surfaces render on trip screens
  As a trKip Planner user
  I want the app's signature curves to appear where the design calls for them
  So that the interface reads as a field journal, not a dashboard

  Background:
    Given the dev server is running
    And a trip "portugal-sample" exists in the local database

  Scenario: All four curve surfaces are present on the trip detail
    When the user visits "/trips/portugal-sample"
    Then a horizontal "TravelYearWaveform"-class SVG renders inside the sheet
    And a vertical "DayInkStrip" SVG renders for each day in the Plan tab
    And a "CompassRosette" SVG is overlaid on the map

  Scenario: Ambient contour marks appear on the trips screen
    When the user visits "/"
    Then ambient contour-line SVGs render in empty corners of the Trips screen
