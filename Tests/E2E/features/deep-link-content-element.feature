Feature: Deep links to a content element

    A content element can be linked by the address of the node it is represented by. Opening
    such a link loads the document the element belongs to, focuses the element in the content
    frame and shows its properties in the inspector.

    Background:
        Given A user with username "admin", password "password" and role "Neos.Neos:Administrator" exists
        And I log in with username "admin" and password "password"

    Scenario: A deep link focuses the content element it points to
        When I navigate to the "Home" page
        And I open the deep link for the first content element of the current document
        Then the content element should be focused in the content frame
        And the address bar should contain the "node" parameter

    Scenario: A deep link for an unknown node shows a warning
        When I navigate to the "Home" page
        And I open the deep link for an unknown node
        Then I should see the flash message "The requested content element could not be found."
