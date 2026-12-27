# JobPilot

**[Online demo](https://jobpilot-demo-ashy.vercel.app)**: the real matching and answer rules on made-up employers. JobPilot itself runs on your own computer.

A personal tool that finds jobs on company career boards and fills out the applications in Chrome. It never presses Submit.

It is separate from Applirt. The board list, matching and answer rules began as copies of Applirt's and are maintained here on their own.

## Start

Needs Node 24+, Google Chrome, and the signed-in `claude` command for drafting written answers.

```
npm install
npm start
```

The dashboard opens at http://127.0.0.1:4117. Upload a resume, fill in your details once, refresh jobs, then start a rehearsal.

- **Rehearsal** fills real forms, takes a screenshot and closes them. Once a form has loaded, the browser blocks everything except page reads and look-ups, so your answers and resume are not sent. Your city or school name is sent when a form looks it up.
- **Open filled form** fills one application in a visible Chrome window and leaves it for you to check and submit. This does send data: many forms upload the resume as soon as it is attached.
- **Needs you** lists questions JobPilot will not answer for you. Saved answers are reused where that is safe.

## How answers are chosen

1. An answer you saved for that question.
2. A fixed rule using your details.
3. For required questions still open, a draft by Claude. Each draft must quote your resume or details, and a quote that is not really there discards the draft. This does not prove the draft is right, so read it.
4. Otherwise it is left for you.

Work authorization is answered only for countries you listed. Legal, demographic, pay, relocation and availability questions never go to Claude. Nothing is drafted for employers whose form sets rules on AI use.

## Limits

- Supports Greenhouse, Lever and Ashby. No Workday, LinkedIn or Indeed.
- Stops at bot checks and account walls. It does not try to get around them.
- The PC must be on and awake.

## Files

Everything personal is in `data/`, which Git ignores: details, resume, answers, screenshots and a separate Chrome profile. Delete the folder to erase it. Drafting sends your resume, your details and the job description to Claude.

`npm run check` runs the type check and tests. `npm run rehearse -- 20 --spread` rehearses from the command line. Set `JOBPILOT_DATA` to use another data folder, and `JOBPILOT_MODEL` to change the drafting model.
