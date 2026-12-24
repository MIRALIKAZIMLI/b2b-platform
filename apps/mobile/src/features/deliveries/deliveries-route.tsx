// Kargocu yolu (F5.1c). `seller` yeteneği; oturum veya toptancı alanı yoksa açılışa döner
// (orders-route ile aynı kural). İzin kontrolü ekranda (no_access kartı).
import { Redirect } from 'expo-router';
import { ActivityIndicator, View } from 'react-native';
import { mobileAreaOf } from '../shell/shell-state';
import { shellStyles } from '../shell/shell-styles';
import { useShell } from '../shell/use-shell';
import { DeliveriesScreen } from './deliveries-screen';

export function DeliveriesRoute() {
  const shell = useShell();
  if (shell.sessionLoading || (shell.hasSession && shell.me === undefined)) {
    return (
      <View style={shellStyles.center}>
        <ActivityIndicator />
      </View>
    );
  }
  if (!shell.hasSession || shell.me === undefined) return <Redirect href="/" />;
  const result = mobileAreaOf(shell.me);
  if (result.kind !== 'area' || result.area !== 'seller') return <Redirect href="/" />;
  return (
    <DeliveriesScreen
      key={shell.activeBusinessId}
      businessId={shell.activeBusinessId}
      permissions={shell.me.activeBusiness?.permissions ?? []}
      timezone={shell.me.timezone ?? null}
    />
  );
}
