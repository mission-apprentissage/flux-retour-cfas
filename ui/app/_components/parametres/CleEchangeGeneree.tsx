import { Alert } from "@codegouvfr/react-dsfr/Alert";
import { Button } from "@codegouvfr/react-dsfr/Button";
import { Input } from "@codegouvfr/react-dsfr/Input";

interface CleEchangeGenereeProps {
  apiKey: string;
  copied: boolean;
  onCopied: () => void;
}

export function CleEchangeGeneree({ apiKey, copied, onCopied }: CleEchangeGenereeProps) {
  return (
    <Alert
      severity="warning"
      title="Copiez votre nouvelle clé d'échange maintenant"
      description={
        <>
          <p className="fr-mt-1w fr-mb-2w">
            Pour des raisons de sécurité, elle ne sera plus affichée une fois cette page quittée. Installez-la dans
            votre ERP pour transmettre vos effectifs.
          </p>
          <Input
            label="Votre clé d'échange"
            state={copied ? "success" : "default"}
            stateRelatedMessage="Clé copiée"
            nativeInputProps={{ value: apiKey, readOnly: true }}
          />
          <Button
            onClick={async () => {
              await navigator.clipboard.writeText(apiKey);
              onCopied();
            }}
          >
            Copier la clé
          </Button>
        </>
      }
      className="fr-mt-2w fr-mb-3w"
    />
  );
}
