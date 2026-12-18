# Supergence design system

## Overview

Supergence is a workbench for conversations, code and agent activity. Give the current task the clearest reading path. A first visit can afford a generous serif greeting. Once a conversation begins, give that space to the transcript, the composer and the work the person came to inspect. Start every visual change with the [brand guide](brand/README.md).

## Colors

Use the near-black workspace canvas, slightly lighter panes and a single warm brown for primary actions and selection. The white setup sheet pairs dark ink with warm off-white secondary controls. Keep contrast legible across each surface. Exact values and surface-specific exceptions live in the [token guide](brand/TOKENS.md) and [CSS tokens](brand/tokens.css).

## Typography

Set greetings in Instrument Serif. Use Instrument Sans for chat, controls and status. Settings use Geist Sans, with Geist Mono for model IDs and endpoints. Reserve JetBrains Mono for code. Keep long replies in a single reading column and put a short, concrete verb on each action.

## Layout

Open the conversation rail on wide screens and keep the workspace inspector available beside the transcript. Align the greeting, transcript and composer to a common reading edge. At narrow widths the history becomes a drawer and the inspector stacks below the conversation. Setup choices read as rows along the existing step rail.

## Elevation & Depth

Separate the chat well, side panes and controls with the existing surface steps. Use hairlines where adjacent surfaces need a boundary. The inset composer and the top highlight on the primary button provide tactile depth. Keep long text on a steady, readable background.

## Components

The composer gives the message a full-width row and groups context, dictation, model selection and Send underneath. The inspector uses an animated underline for tool selection and an interactive split track with a live percentage. A press gets immediate feedback. Restored history stays still. Follow the component recipes and reduced-motion behavior in [Components](brand/COMPONENTS.md) and [Motion](brand/MOTION.md).

## Do's and Don'ts

Give each surface a clear primary action, a visible keyboard focus state and honest feedback. Keep the product's own palette, type and components when consulting external references. The [skill guide](brand/SKILLS.md) records what to borrow from each reference, and the [project agreements](AGENTS.md) define the review required before shipping UI.
