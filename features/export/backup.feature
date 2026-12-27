Feature: Back up every trip
  Scenario: Move the Portugal sample to another device
    Given I have the Portugal sample with a booking attachment and a budget
    When I back up everything and restore the zip on an empty device
    Then both devices have the same trip records and attachment files
