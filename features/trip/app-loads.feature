Feature: App loads
  As a traveller
  I want the app to load successfully
  So that I can start planning trips

  Scenario: App renders the trips view by default
    Given I open the app
    Then I should see the trips page

  Scenario: The frame of the app cannot start
    Given I open the app
    When I open Settings and the frame cannot start
    Then I can try again, save a backup or delete all trips
