# First-run welcome waits for the coach's asks

A new player whose coach is waiting on them (an event to accept, an
acknowledgement, a task due) no longer gets the first-run welcome, which
would hide those asks. `isPlayerFirstRun` checks `asksParts(data.asks)`
again: the #2991 merge dropped the check by accident. CH-2312 pins both
cases.
