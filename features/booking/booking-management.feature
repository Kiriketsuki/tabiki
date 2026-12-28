Feature: Booking management
  As a trip planner
  I want to keep booking details, links, and files alongside my itinerary
  So that my trip context survives edit, export, and re-import flows

  Background:
    Given the booking trip "Japan Spring 2026" with slug "japan-2026" is seeded

  Scenario: Create a flight booking
    When I open the booking list for "Japan Spring 2026"
    And I start creating a booking using:
      | type              | flight           |
      | name              | ANA NH203        |
      | provider          | ANA              |
      | confirmation_code | ABC123           |
      | date_start        | 2026-04-01T10:30 |
      | date_end          | 2026-04-01T14:00 |
      | airline           | ANA              |
      | flight_number     | NH203            |
      | departure_time    | 2026-04-01T10:30 |
      | arrival_time      | 2026-04-01T14:00 |
    And I save the booking form
    Then the booking card named "ANA NH203" shows type "Flight"
    And the booking card named "ANA NH203" shows status "Not confirmed"
    And the booking card named "ANA NH203" shows confirmation "ABC123"
    And the booking persists after app restart

  Scenario: Create a hotel booking spanning multiple days
    When I open the booking list for "Japan Spring 2026"
    And I start creating a booking using:
      | type              | hotel            |
      | name              | Shinjuku Granbell |
      | provider          | Booking.com      |
      | confirmation_code | HT-99887         |
      | date_start        | 2026-04-01T15:00 |
      | date_end          | 2026-04-04T11:00 |
      | property_name     | Shinjuku Granbell |
      | room_type         | Double           |
    And I save the booking form
    Then the booking card named "Shinjuku Granbell" shows type "Hotel"
    And the booking card named "Shinjuku Granbell" shows date range "Wed 1 Apr"
    And the booking card named "Shinjuku Granbell" shows date range "Sat 4 Apr"

  Scenario: Create a restaurant booking
    When I open the booking list for "Japan Spring 2026"
    And I start creating a booking using:
      | type             | restaurant       |
      | name             | Ichiran Shibuya  |
      | restaurant_name  | Ichiran Shibuya  |
      | reservation_time | 2026-04-02T19:00 |
      | party_size       | 2                |
    And I save the booking form
    Then the booking card named "Ichiran Shibuya" shows type "Restaurant"
    And the booking card named "Ichiran Shibuya" shows detail badge "2 people"

  Scenario: Create an activity booking
    When I open the booking list for "Japan Spring 2026"
    And I start creating a booking using:
      | type         | activity           |
      | name         | teamLab Borderless |
      | venue        | teamLab Borderless |
      | time_slot    | 15:00              |
      | ticket_count | 2                  |
    And I save the booking form
    Then the booking card named "teamLab Borderless" shows type "Activity"
    And the booking card named "teamLab Borderless" shows detail badge "2 tickets"

  Scenario: Create a generic booking with custom fields
    When I open the booking list for "Japan Spring 2026"
    And I start creating a booking using:
      | type | generic            |
      | name | Pocket WiFi Rental |
    And I add the custom field "Pickup" with value "Narita Airport Post Office"
    And I add the custom field "Return" with value "Any post office"
    And I save the booking form
    Then the booking card named "Pocket WiFi Rental" shows type "Other"

  Scenario: Enforce the booking status lifecycle
    When I open the booking list for "Japan Spring 2026"
    And I start creating a booking using:
      | type              | flight           |
      | name              | ANA NH203        |
      | provider          | ANA              |
      | confirmation_code | ABC123           |
      | airline           | ANA              |
      | flight_number     | NH203            |
      | departure_time    | 2026-04-01T10:30 |
      | arrival_time      | 2026-04-01T14:00 |
    And I save the booking form
    And I change the booking status to "Confirmed"
    Then the booking card named "ANA NH203" shows status "Confirmed"
    When I change the booking status to "Cancelled"
    Then the booking card named "ANA NH203" shows status "Cancelled"
    And the status selector does not offer "Not confirmed"

  Scenario: Link a hotel booking to multiple itinerary items
    When I open the booking list for "Japan Spring 2026"
    And I start creating a booking using:
      | type          | hotel             |
      | name          | Shinjuku Granbell |
      | property_name | Shinjuku Granbell |
      | date_start    | 2026-04-01T15:00  |
      | date_end      | 2026-04-04T11:00  |
    And I save the booking form
    And I link the current booking to item "Stay at Shinjuku - Day 1"
    And I link the current booking to item "Stay at Shinjuku - Day 2"
    And I link the current booking to item "Stay at Shinjuku - Day 3"
    Then the current booking shows 3 stops
    And the item "Stay at Shinjuku - Day 1" shows a booking indicator
    And the item "Stay at Shinjuku - Day 2" shows a booking indicator
    And the item "Stay at Shinjuku - Day 3" shows a booking indicator

  Scenario: Edit a booking detail field
    When I open the booking list for "Japan Spring 2026"
    And I start creating a booking using:
      | type           | flight           |
      | name           | ANA NH203        |
      | provider       | ANA              |
      | airline        | ANA              |
      | flight_number  | NH203            |
      | departure_time | 2026-04-01T10:30 |
      | arrival_time   | 2026-04-01T14:00 |
    And I save the booking form
    And I update the current booking flight number to "NH205"
    Then the booking card named "ANA NH203" shows summary "NH205"

  Scenario: Attach and delete booking files
    When I open the booking list for "Japan Spring 2026"
    And I start creating a booking using:
      | type             | restaurant       |
      | name             | Ichiran Shibuya  |
      | restaurant_name  | Ichiran Shibuya  |
      | reservation_time | 2026-04-02T19:00 |
      | party_size       | 2                |
    And I save the booking form
    And I attach the document file "ana-confirmation.pdf" with mime type "application/pdf"
    And I attach the photo file "menu.jpg" with mime type "image/jpeg"
    Then the attachment list shows "ana-confirmation.pdf"
    And the attachment list shows "menu.jpg"
    And the photo attachment "menu.jpg" shows a thumbnail
    When I delete the attachment "ana-confirmation.pdf"
    Then the attachment list does not show "ana-confirmation.pdf"

  Scenario: Export and re-import preserves booking data
    When I open the booking list for "Japan Spring 2026"
    And I start creating a booking using:
      | type              | flight           |
      | name              | ANA NH203        |
      | provider          | ANA              |
      | confirmation_code | ABC123           |
      | airline           | ANA              |
      | flight_number     | NH203            |
      | departure_time    | 2026-04-01T10:30 |
      | arrival_time      | 2026-04-01T14:00 |
    And I save the booking form
    And I change the booking status to "Confirmed"
    And I link the current booking to item "Fly to Tokyo"
    And I attach the document file "ana-confirmation.pdf" with mime type "application/pdf"
    And I export and re-import the seeded trip
    Then the imported trip contains the booking "ANA NH203" with status "confirmed"
    And the imported booking "ANA NH203" keeps confirmation "ABC123"
    And the imported booking "ANA NH203" remains linked to item "Fly to Tokyo"
    And the imported booking "ANA NH203" preserves attachment metadata

  Scenario: Deleting a booking removes links and attachments
    When I open the booking list for "Japan Spring 2026"
    And I start creating a booking using:
      | type              | flight           |
      | name              | ANA NH203        |
      | provider          | ANA              |
      | confirmation_code | ABC123           |
      | airline           | ANA              |
      | flight_number     | NH203            |
      | departure_time    | 2026-04-01T10:30 |
      | arrival_time      | 2026-04-01T14:00 |
    And I save the booking form
    And I link the current booking to item "Fly to Tokyo"
    And I attach the document file "ana-confirmation.pdf" with mime type "application/pdf"
    And the attachment file "ana-confirmation.pdf" exists on the device
    And the old private folder holds a file at the same path as "ana-confirmation.pdf"
    When I delete the current booking
    Then the booking list does not contain "ANA NH203"
    And the item "Fly to Tokyo" shows no booking indicator
    And the attachment file "ana-confirmation.pdf" is removed from the device
