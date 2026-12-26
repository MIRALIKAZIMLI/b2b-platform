// Kargocu yolları (F5.1c liste, F5.2b teslim ekranı). `seller` yeteneği; oturum veya toptancı alanı yoksa açılışa döner
// (orders-route ile aynı kural). İzin kontrolü ekranda (no_access kartı).
import { Redirect } from 'expo-router';
import type { ReactElement } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { mobileAreaOf } from '../shell/shell-state';
import { shellStyles } from '../shell/shell-styles';
import { useShell } from '../shell/use-shell';
import { DeliveriesScreen } from './deliveries-screen';
import { DeliveryActionScreen } from './delivery-action-screen';

type Shell = ReturnType<typeof useShell>;
type ReadyShell = Shell & { readonly me: NonNullable<Shell['me']> };

/** Oturum + toptancı alanı hazırsa içerik, değilse yükleniyor / açılışa dönüş. */
export function SellerGate({ render }: { readonly render: (shell: ReadyShell) => ReactElement }) {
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
  return render({ ...shell, me: shell.me });
}

export function DeliveriesRoute() {
  return (
    <SellerGate
      render={(shell) => (
        <DeliveriesScreen
          key={shell.activeBusinessId}
          businessId={shell.activeBusinessId}
          userId={shell.me.id ?? ''}
          permissions={shell.me.activeBusiness?.permissions ?? []}
          timezone={shell.me.timezone ?? null}
        />
      )}
    />
  );
}

/** F5.2b teslim ekranı (`/deliveries/[id]`). */
export function DeliveryActionRoute({ deliveryId }: { readonly deliveryId: string }) {
  return (
    <SellerGate
      render={(shell) => (
        <DeliveryActionScreen
          key={`${shell.activeBusinessId ?? ''}-${deliveryId}`}
          deliveryId={deliveryId}
          businessId={shell.activeBusinessId}
          userId={shell.me.id ?? ''}
          permissions={shell.me.activeBusiness?.permissions ?? []}
        />
      )}
    />
  );
}
