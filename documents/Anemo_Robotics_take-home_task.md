# Anemo Robotics take-home task

Thanks again for the chat this week. As the next step, we'd like you to build something small for us. We want to see how you work with AI tools, how you put a web app and an ML backend together, and above all how you approach an open problem.

There is no right answer. Use any AI coding tools and any other tools you like. Pick the angle you find most interesting yourself, not the one you think we want, and show us what you're good at.

## The challenge

AnemoHub is our platform for analysing underwater video. This is how it works today: a biologist uploads raw video, labels it, trains a model and runs it to get results. What they usually care about is which species were there, how many fish of each, and how they interact with each other. Getting there can take a lot of manual work.

**Your challenge: build a small web app that helps them get to those answers faster and more easily.**

Don't try to solve the whole problem. Pick one part of the flow and make it as easy as possible for them to analyse their footage. You won't get access to AnemoHub, so build something of your own from scratch.

## What your app must do

Keep it small, but all three of these must work:

1. **A live web app that takes any video.** It's online, and we can upload one of our own videos and see something happen.
2. **One ML model of your choice, interactive from the app.** The user can work with it directly in the browser, not just see its output. Any kind of model counts, from a fish detector to an LLM.
3. **Saved data.** Reload the page and the work is still there.

Use any stack and any tools you like.

## Be creative

Anything goes, as long as it helps the analysis. A few examples, just to show how wide this can go:

- **Ask the video.** A chat assistant the biologist can ask "when did an octopus show up?" or "which clips are worth checking?"
- **Skip the empty water.** Find the moments where something is actually happening.
- **Click instead of draw.** Click on a fish and get a box or mask back.
- **Name it once.** Group similar-looking fish so the biologist labels a group, not every single fish.

These are just ideas. **We'd much rather see something we haven't thought of.** Thinking outside the box matters a lot to us, so be creative. Pretrained models and hosted APIs are more than welcome: we care about how you use them, not whether you trained them.

## The videos

You'll find short clips from our own cameras in this video folder: https://drive.google.com/drive/folders/1jHNa_l79q7ipuqJEc5JrBAvYk25cj694

| Set | What you'll see |
| --- | --- |
| Harbour | Lots going on: several fish species and an octopus |
| Open water | Almost nothing: mostly empty water, the real-life norm |
| Offshore wind farm | Footage from around a turbine foundation |

The clips are for this challenge only. Please don't publish them or put them in a public repo; load them from a private link or let the user upload them.

## What to send us

1. **A link to a working web app we can try.** Hosted anywhere free is fine, as long as it still runs when we test it and doesn't need our own API keys. We should be able to upload one of our own videos and see something happen.
2. **A Git repo.** Work with Git as you go, so we can follow how the project grew.
3. **A short README** (half a page is enough):
   - which part of the problem you chose, and why
   - how the ML or algorithm part works, and where it fails
   - which parts AI tools wrote, and what you checked or changed yourself
   - what you would do next with another week

## Time and deadline

We expect it to take **about 2 to 3 hours**. If you get carried away and want to spend more, that's up to you, but it is not expected.

Please send everything **at least 24 hours before your follow-up call** (Deadline: Tuesday 10:00), by replying to our email. The call will be on Thursday, 3 December at 10:00.

## What we look at, and the follow-up call

We look at whether your choices make sense, whether you can explain what you built and why, and how well your way of working fits ours.

The follow-up is an online call of about 40 minutes with Biel and Razvan:

1. You demo the app and tell us what you built and why.
2. We go through the code together: how it works and why you chose that approach.
3. We get a bit more technical and talk more about the role.
4. Questions both ways.

We won't use your code; this is only for the interview. Questions about the task? Just reply to the email.

Most of all, have fun with it. We think it's a fun challenge, and we're looking forward to seeing what you come up with.

Biel and Razvan, Anemo Robotics
