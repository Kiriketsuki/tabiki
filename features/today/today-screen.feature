Feature: Today screen with the next stop
  As a person on a travel day
  I want one screen with the next stop
  So that I know what comes next, when, where and with which booking

  Scenario Outline: <moment>
    Given the sample trip is on the phone
    And the clock shows <time> on <date> in <place>
    When I open the Today screen
    Then the screen says "<headline>"
    And the next stop is "<stop>" at "<start>" with the label "<label>"

    Examples:
      | moment                | time  | date       | place     | headline                  | label                 | start | stop                           |
      | Before the first stop | 07:00 | 2027-05-11 | Lisbon    |                           | Next, in 2 h 30 min   | 09:30 | Jerónimos Monastery            |
      | Between two stops     | 13:05 | 2027-05-14 | Lisbon    |                           | Next, in 25 min       | 13:30 | Check in at Sample House Porto |
      | A stop just started   | 09:35 | 2027-05-11 | Lisbon    |                           | Now, since 09:30      | 09:30 | Jerónimos Monastery            |
      | Late at night         | 22:40 | 2027-05-11 | Lisbon    | Today is done.            | Tomorrow, Wed 12 May  | 08:41 | Train from Rossio to Sintra    |
      | Day before the trip   | 18:00 | 2027-05-09 | Singapore | The trip starts tomorrow. | Tonight, in 5 h 50 min | 23:50 | Flight to Lisbon               |

  Scenario: During a stop
    Given the sample trip is on the phone
    And the clock shows 11:25 on 2027-05-10 in Lisbon
    When I open the Today screen
    Then the line at the top shows "Now, until 11:30", "Leave bags at Sample House Lisbon" and "EXAMPLE2"
    And the next stop is "Lunch at the food market" at "12:15" with the label "Next, in 50 min"

  Scenario: A day with no plan
    Given the sample trip is on the phone, with no stops on 2027-05-13
    And the clock shows 10:00 on 2027-05-13 in Lisbon
    When I open the Today screen
    Then the screen says "No plan today."
    And the next stop is "Check out of Sample House Lisbon" at "08:30" with the label "Tomorrow, Fri 14 May"

  Scenario: The last stop of the trip is over
    Given the sample trip is on the phone
    And the clock shows 00:00 on 2027-05-17 in Lisbon
    When I open the Today screen
    Then the screen says "The trip is over."
    And there is no next stop
    And the link "See the whole trip" leads to "/trips/portugal-sample"

  Scenario: The time moves on while the screen is open
    Given the sample trip is on the phone
    And the clock shows 13:05 on 2027-05-14 in Lisbon
    When I open the Today screen
    And 40 minutes pass
    Then the next stop is "Tile hall at São Bento Station" at "14:15" with the label "Next, in 30 min"

  Scenario: The notes of the day are one tap away
    Given the sample trip is on the phone, with the note "Ticket order 4711" on 2027-05-14
    And the clock shows 13:05 on 2027-05-14 in Lisbon
    When I open the Today screen
    And I tap "Notes"
    Then a sheet with the title "Notes for today" shows "Ticket order 4711"
