# Answers for the forms about data

**This is a draft for the owner, and no advice from a lawyer.** Each answer comes from the code and says the same as `/privacy.html`.

## What leaves the phone

| Data                                          | Goes to                         | When                          | Can the maker of Tabiki read it?  |
| --------------------------------------------- | ------------------------------- | ----------------------------- | --------------------------------- |
| Email address and password of a planner       | Google Firebase                 | A planner signs in            | The address, but not the password |
| A locked copy of a trip                       | Google Firebase                 | A planner sends a trip        | No                                |
| The words of a search and the area of the map | Overpass, FOSSGIS               | A person searches for a place | No                                |
| The trips, without tickets, on Android        | The person's own Google account | The backup of the phone is on | No                                |
| The area of the map                           | OpenFreeMap                     | The map shows it              | No                                |
| The network address of the phone              | Each of these servers           | With each question            | Not in the app                    |
| Nothing about the person                      | Frankfurter                     | A budget needs exchange rates | No                                |

Tabiki has no code for advertisement, for tracking or for reports about its use. It does not ask for the place of the phone, the camera, the contacts or the pictures. A person chooses each file.

## Google: Data safety

Google needs this form for a public page. An app that is only on the internal track [does not need it](https://support.google.com/googleplay/android-developer/answer/10787469).

| Question                             | Answer        | Reason                                                                                                                                                                                                                                                     |
| ------------------------------------ | ------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Does the app collect data?           | Yes           | The email address of a planner. The form counts all data that leaves the phone                                                                                                                                                                             |
| Which data, and why?                 | Email address | Account management and a function of the app. A person who only reads a trip gives none                                                                                                                                                                    |
| Does a locked trip count?            | No            | The form leaves out data that only the sender and the receiver can read                                                                                                                                                                                    |
| Does the backup of the phone count?  | No            | The data goes to the own Google account of the person, and Tabiki cannot open it. Google [says this](https://support.google.com/googleplay/android-developer/answer/10787469) about a backup to Google Drive, but it does not name the backup of the phone |
| Is all data locked on its way?       | Yes           | The app asks each server with HTTPS                                                                                                                                                                                                                        |
| Can a person ask to delete the data? | Yes           | The planner writes to the address for questions. A link to a trip ends in the app                                                                                                                                                                          |

**Open:** the words of a search go to a server of FOSSGIS. The safe answer is to name them as "In-app search history", without an account and only for a function of the app.

## Apple: App Privacy

| Question                     | Answer                                                       |
| ---------------------------- | ------------------------------------------------------------ |
| Does the app track a person? | No                                                           |
| Contact info, email address  | Yes, for a function of the app, and it belongs to the person |
| Search history               | The same open point as at Google                             |
| All other kinds              | No                                                           |

## Apple: locked data

Apple asks if the app locks data. The answer is yes: it uses HTTPS and the normal functions of the phone (AES and HKDF) to lock a trip. Apple then asks more questions about the laws for export. **The owner must answer them.**
