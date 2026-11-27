import { router, useLocalSearchParams } from "expo-router";
import { View, StyleSheet } from "react-native";
import { problemMessage } from "../../../src/api/messages";
import { useDogs, useEnrollments } from "../../../src/api/queries";
import { RewardBox } from "../../../src/features/RewardBox";
import { AppText } from "../../../src/ui/AppText";
import { Button } from "../../../src/ui/Button";
import { InlineNotice } from "../../../src/ui/InlineNotice";
import { PlaceholderBlock } from "../../../src/ui/PlaceholderBlock";
import { QueryState } from "../../../src/ui/QueryState";
import { ROUTE_TITLES } from "../../../src/ui/routeTitles";
import { Screen } from "../../../src/ui/Screen";
import { space } from "../../../src/ui/tokens";

function Body({ id }: { id: string }) {
  const list = useEnrollments();
  const dogs = useDogs();
  const enrollment = list.data?.find((e) => e.id === id);
  const dogName = dogs.data?.find((d) => d.id === enrollment?.dog_id)?.name ?? "Your dog";

  return (
    <QueryState query={list} ground="navy" placeholder={<PlaceholderBlock height={320} />}>
      {!enrollment ? (
        <InlineNotice kind="error">
          {problemMessage({ type: "not-found", title: "", status: 404, detail: "" })}
        </InlineNotice>
      ) : enrollment.finished_at === null ? (
        <View style={styles.stack}>
          <InlineNotice kind="info">{`${dogName} has not finished this challenge yet, so the box is still locked.`}</InlineNotice>
          <Button
            kind="primary"
            label="Back to the stamp card"
            onPress={() => router.replace({ pathname: "/enrollments/[enrollmentId]", params: { enrollmentId: id } })}
          />
        </View>
      ) : (
        <View style={styles.stack}>
          <AppText variant="h1" role="heading" level={1}>
            {`${dogName} finished the ${enrollment.title}`}
          </AppText>
          <RewardBox kind="challenge" enrollmentId={id} dogName={dogName} title={enrollment.title} />
        </View>
      )}
    </QueryState>
  );
}

export default function RewardBoxScreen() {
  const { enrollmentId } = useLocalSearchParams<{ enrollmentId: string }>();
  const list = useEnrollments();
  const finished = list.data?.find((e) => e.id === enrollmentId)?.finished_at != null;
  // A finished box has one heading, the dog's finish; the generic title only stands in otherwise.
  return (
    <Screen ground="navy" title={finished ? undefined : ROUTE_TITLES["/enrollments/[enrollmentId]/reward"]}>
      <Body id={String(enrollmentId)} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  stack: { gap: space.s18 },
});
