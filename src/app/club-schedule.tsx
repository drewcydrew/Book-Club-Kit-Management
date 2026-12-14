import { Redirect } from 'expo-router';

// Club schedules moved to Schedule. Links to the old page still choose their library, and Home explains what to do.
export default function ClubSchedule() {
  return <Redirect href="/" />;
}
