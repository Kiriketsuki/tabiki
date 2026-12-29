Feature: The licences of the parts in the phone app
  A person can read them on the same phone during a journey.

  Scenario: Read the licence of a part
    Given the phone has a licence for its pages and one for the phone
    When I open the licences from Settings
    Then I can find a phone part by name and read its version and licence
    And I can go back to Settings

  Scenario: The web page has no phone licences
    When the user visits "/settings?show=licences"
    Then Settings has no link to the phone licences
